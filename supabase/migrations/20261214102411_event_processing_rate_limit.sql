-- Phase 5B: event processing pipeline + shared rate limiting.

-- 1. Processing metadata on security_events.
alter table public.security_events
  add column attempts int not null default 0,
  add column last_error text,
  add column claimed_at timestamptz,
  add column processed_at timestamptz;

alter table public.security_events
  drop constraint security_events_status_check;
alter table public.security_events
  add constraint security_events_status_check
  check (status in ('pending','processing','processed','failed','dead'));

create index security_events_claim_idx
  on public.security_events (status, occurred_at)
  where status in ('pending','processing');

-- One alert per (rule, event) — belt-and-braces dedupe on top of the
-- single-processing guarantee.
create unique index alerts_event_rule_idx
  on public.alerts (event_id, rule_id)
  where event_id is not null and rule_id is not null;

-- 2. Claim a batch of events for processing. SKIP LOCKED makes concurrent
-- workers safe; stale 'processing' claims (>5 min) are reclaimable.
create or replace function public.claim_security_events(p_limit int)
returns setof public.security_events
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with claimed as (
    select e.id
    from public.security_events e
    where e.status = 'pending'
       or (e.status = 'processing'
           and e.claimed_at < now() - interval '5 minutes')
    order by e.occurred_at
    limit greatest(1, least(coalesce(p_limit, 50), 500))
    for update skip locked
  )
  update public.security_events e
  set status = 'processing',
      claimed_at = now(),
      attempts = e.attempts + 1
  from claimed
  where e.id = claimed.id
  returning e.*;
end;
$$;

alter function public.claim_security_events(int) owner to postgres;
revoke all on function public.claim_security_events(int) from public, anon, authenticated;
grant execute on function public.claim_security_events(int) to service_role;

-- 3. Record the outcome of processing one event.
create or replace function public.complete_event_processing(
  p_event_id uuid,
  p_status text,
  p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempts int;
begin
  if p_status not in ('processed', 'failed') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  select attempts into v_attempts
  from public.security_events where id = p_event_id;
  if not found then
    raise exception 'event_not_found' using errcode = '22023';
  end if;

  update public.security_events
  set status = case
        when p_status = 'failed' and v_attempts >= 5 then 'dead'
        else p_status
      end,
      last_error = p_error,
      processed_at = now(),
      claimed_at = null
  where id = p_event_id;
end;
$$;

alter function public.complete_event_processing(uuid, text, text) owner to postgres;
revoke all on function public.complete_event_processing(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.complete_event_processing(uuid, text, text)
  to service_role;

-- 4. Shared fixed-window rate limiter. One row per (bucket key); the
-- upsert is atomic so enforcement holds across instances.
create table public.rate_limit_buckets (
  bucket_key text primary key,
  window_start timestamptz not null,
  hits int not null default 0
);
alter table public.rate_limit_buckets enable row level security;
alter table public.rate_limit_buckets force row level security;
revoke all on public.rate_limit_buckets from anon, authenticated;

create or replace function public.rate_limit_hit(
  p_key text,
  p_limit int,
  p_window_seconds int
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window int := greatest(1, least(coalesce(p_window_seconds, 60), 3600));
  v_limit int := greatest(1, least(coalesce(p_limit, 60), 10000));
  v_window_start timestamptz;
  v_hits int;
  v_allowed boolean;
begin
  v_window_start := to_timestamp(
    floor(extract(epoch from now()) / v_window) * v_window
  );

  insert into public.rate_limit_buckets (bucket_key, window_start, hits)
  values (p_key, v_window_start, 1)
  on conflict (bucket_key) do update
    set hits = case
          when public.rate_limit_buckets.window_start = v_window_start
            then public.rate_limit_buckets.hits + 1
          else 1
        end,
        window_start = v_window_start
  returning hits into v_hits;

  v_allowed := v_hits <= v_limit;

  -- Opportunistic cleanup (~1% of calls) keeps the table bounded.
  if random() < 0.01 then
    delete from public.rate_limit_buckets
    where window_start < now() - interval '1 day';
  end if;

  return jsonb_build_object(
    'allowed', v_allowed,
    'hits', v_hits,
    'limit', v_limit,
    'retry_after', case
      when v_allowed then 0
      else v_window - extract(epoch from now())::int % v_window
    end
  );
end;
$$;

alter function public.rate_limit_hit(text, int, int) owner to postgres;
revoke all on function public.rate_limit_hit(text, int, int) from public;
grant execute on function public.rate_limit_hit(text, int, int)
  to anon, authenticated, service_role;
