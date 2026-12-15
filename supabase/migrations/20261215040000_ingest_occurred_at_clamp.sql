-- Restore occurred_at clamping dropped by 20261215010100_ingest_scope_error
-- (that migration redefined ingest_event for insufficient_scope and lost the
-- 400-day/1-hour bounds from 20261214130000). Same function, clamp restored.
create or replace function public.ingest_event(
  p_prefix text,
  p_secret text,
  p_type text,
  p_severity text,
  p_payload jsonb default '{}'::jsonb,
  p_source jsonb default '{}'::jsonb,
  p_dedupe_key text default null,
  p_occurred_at timestamptz default now()
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key record;
  v_event_id uuid;
  v_type text := btrim(p_type);
  v_dedupe text := nullif(btrim(coalesce(p_dedupe_key, '')), '');
  v_occurred timestamptz := coalesce(p_occurred_at, now());
begin
  if char_length(v_type) < 1 or char_length(v_type) > 120 then
    raise exception 'invalid_event_type' using errcode = '22023';
  end if;
  if p_severity not in ('info', 'warning', 'critical') then
    raise exception 'invalid_severity' using errcode = '22023';
  end if;
  if char_length(coalesce(p_payload::text, '')) > 65536
     or char_length(coalesce(p_source::text, '')) > 16384 then
    raise exception 'payload_too_large' using errcode = '22023';
  end if;

  -- Clamp rather than reject: extreme timestamps are almost always clock
  -- bugs, and losing the event would be worse than correcting the time.
  v_occurred := greatest(v_occurred, now() - interval '400 days');
  v_occurred := least(v_occurred, now() + interval '1 hour');

  select k.key_id, k.org_id, k.project_id, k.scopes into v_key
  from public.validate_api_key(p_prefix, p_secret) k;

  if v_key.key_id is null then
    return null;
  end if;

  if not ('ingest' = any (v_key.scopes)) then
    raise exception 'insufficient_scope' using errcode = '42501';
  end if;

  begin
    insert into public.security_events (
      org_id, project_id, api_key_id, type, severity,
      occurred_at, source, payload, dedupe_key
    )
    values (
      v_key.org_id, v_key.project_id, v_key.key_id, v_type, p_severity,
      v_occurred,
      coalesce(p_source, '{}'::jsonb),
      coalesce(p_payload, '{}'::jsonb),
      v_dedupe
    )
    returning id into v_event_id;
  exception
    when unique_violation then
      return null; -- duplicate dedupe_key
  end;

  return v_event_id;
end;
$$;

alter function public.ingest_event(text, text, text, text, jsonb, jsonb, text, timestamptz)
  owner to postgres;
revoke all on function public.ingest_event(text, text, text, text, jsonb, jsonb, text, timestamptz)
  from public;
grant execute on function public.ingest_event(text, text, text, text, jsonb, jsonb, text, timestamptz)
  to anon, authenticated;
