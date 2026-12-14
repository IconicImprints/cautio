-- Phase 6: notifications (webhooks, deliveries, preferences), worker run
-- monitoring, and per-project event retention.

alter table public.projects
  add column retention_days integer not null default 90
    check (retention_days between 7 and 3650);

-- ---------------------------------------------------------------------------
-- Webhook endpoints (per project). secret is the HMAC signing key; it is only
-- returned once at creation and never exposed via list RPCs.
-- ---------------------------------------------------------------------------
create table public.webhooks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  url text not null check (char_length(url) between 8 and 2048),
  secret text not null,
  events text[] not null default '{alert.created}',
  enabled boolean not null default true,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index webhooks_project_idx on public.webhooks (project_id) where enabled;

alter table public.webhooks enable row level security;
alter table public.webhooks force row level security;
revoke all on public.webhooks from anon, authenticated;
grant select on public.webhooks to authenticated;

create policy webhooks_select_member on public.webhooks
  for select to authenticated
  using (public.is_org_member(org_id));

-- ---------------------------------------------------------------------------
-- Notification preferences (one row per project).
-- ---------------------------------------------------------------------------
create table public.notification_preferences (
  project_id uuid primary key references public.projects (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  email_enabled boolean not null default false,
  min_severity text not null default 'warning'
    check (min_severity in ('info', 'warning', 'critical')),
  updated_at timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
alter table public.notification_preferences force row level security;
revoke all on public.notification_preferences from anon, authenticated;
grant select on public.notification_preferences to authenticated;
create policy notification_prefs_select_member on public.notification_preferences
  for select to authenticated
  using (public.is_org_member(org_id));

-- ---------------------------------------------------------------------------
-- Notification deliveries: one row per (alert, channel target). Written only
-- by the service-role worker; members can read status for their projects.
-- ---------------------------------------------------------------------------
create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  alert_id uuid references public.alerts (id) on delete cascade,
  webhook_id uuid references public.webhooks (id) on delete set null,
  channel text not null check (channel in ('webhook', 'email')),
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  last_error text,
  response_code integer,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notification_deliveries_project_idx
  on public.notification_deliveries (project_id, created_at desc);
create index notification_deliveries_pending_idx
  on public.notification_deliveries (status, created_at)
  where status in ('pending', 'failed');

alter table public.notification_deliveries enable row level security;
alter table public.notification_deliveries force row level security;
revoke all on public.notification_deliveries from anon, authenticated;
grant select on public.notification_deliveries to authenticated;
create policy notification_deliveries_select_member on public.notification_deliveries
  for select to authenticated
  using (public.is_org_member(org_id));

-- ---------------------------------------------------------------------------
-- Worker run log: one row per worker invocation.
-- ---------------------------------------------------------------------------
create table public.worker_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  claimed integer not null default 0,
  processed integer not null default 0,
  failed integer not null default 0,
  alerts integer not null default 0,
  notifications_sent integer not null default 0,
  notifications_failed integer not null default 0,
  error text
);
alter table public.worker_runs enable row level security;
alter table public.worker_runs force row level security;
revoke all on public.worker_runs from anon, authenticated;
-- members may read run history
create policy worker_runs_select_member on public.worker_runs
  for select to authenticated using (true);
grant select on public.worker_runs to authenticated;

-- ---------------------------------------------------------------------------
-- Webhook CRUD RPCs (membership resolved from the project; secret returned
-- once at creation, never stored hashed because it is needed to sign).
-- ---------------------------------------------------------------------------
create or replace function public.webhook_input_valid(p_url text, p_events text[])
returns boolean
language sql immutable set search_path = '' as $$
  select p_url ~ '^https?://' and char_length(p_url) <= 2048
     and (p_events is null or p_events <@ array['alert.created']::text[]);
$$;

create or replace function public.create_webhook(
  p_project_id uuid, p_url text, p_events text[] default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects%rowtype;
  v_id uuid;
  v_secret text;
begin
  select * into v_project from public.projects where id = p_project_id;
  if not found or not public.is_org_member(v_project.org_id) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  if not public.webhook_input_valid(p_url, p_events) then
    raise exception 'invalid_webhook' using errcode = '22023';
  end if;
  v_secret := 'whsec_' || encode(extensions.gen_random_bytes(24), 'base64');
  insert into public.webhooks (org_id, project_id, url, secret, events, created_by)
  values (v_project.org_id, p_project_id, p_url, v_secret,
          coalesce(p_events, array['alert.created']::text[]), auth.uid())
  returning id into v_id;
  insert into public.audit_log (org_id, project_id, actor_id, action, entity)
  values (v_project.org_id, p_project_id, auth.uid(), 'webhook.created',
          jsonb_build_object('webhook_id', v_id));
  return jsonb_build_object('id', v_id, 'secret', v_secret);
end $$;

create or replace function public.update_webhook(
  p_webhook_id uuid, p_url text, p_events text[], p_enabled boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_hook public.webhooks%rowtype;
begin
  select * into v_hook from public.webhooks where id = p_webhook_id;
  if not found or not public.is_org_member(v_hook.org_id) then
    raise exception 'webhook_not_found' using errcode = 'P0002';
  end if;
  if p_url is not null and not public.webhook_input_valid(p_url, p_events) then
    raise exception 'invalid_webhook' using errcode = '22023';
  end if;
  update public.webhooks set
    url = coalesce(p_url, url),
    events = coalesce(p_events, events),
    enabled = coalesce(p_enabled, enabled),
    updated_at = now()
  where id = p_webhook_id;
end $$;

create or replace function public.delete_webhook(p_webhook_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_hook public.webhooks%rowtype;
begin
  select * into v_hook from public.webhooks where id = p_webhook_id;
  if not found or not public.is_org_member(v_hook.org_id) then
    raise exception 'webhook_not_found' using errcode = 'P0002';
  end if;
  delete from public.webhooks where id = p_webhook_id;
  insert into public.audit_log (org_id, project_id, actor_id, action, entity)
  values (v_hook.org_id, v_hook.project_id, auth.uid(), 'webhook.deleted',
          jsonb_build_object('webhook_id', p_webhook_id));
end $$;

-- Rotate webhook secret; returns the new secret once.
create or replace function public.rotate_webhook_secret(p_webhook_id uuid)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_hook public.webhooks%rowtype;
  v_secret text;
begin
  select * into v_hook from public.webhooks where id = p_webhook_id;
  if not found or not public.is_org_member(v_hook.org_id) then
    raise exception 'webhook_not_found' using errcode = 'P0002';
  end if;
  v_secret := 'whsec_' || encode(extensions.gen_random_bytes(24), 'base64');
  update public.webhooks set secret = v_secret, updated_at = now()
  where id = p_webhook_id;
  return v_secret;
end $$;

-- ---------------------------------------------------------------------------
-- Notification preferences RPC.
-- ---------------------------------------------------------------------------
create or replace function public.set_notification_preferences(
  p_project_id uuid, p_email_enabled boolean, p_min_severity text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.projects where id = p_project_id;
  if not found or not public.is_org_member(v_org) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  if p_min_severity not in ('info', 'warning', 'critical') then
    raise exception 'invalid_severity' using errcode = '22023';
  end if;
  insert into public.notification_preferences (project_id, org_id, email_enabled, min_severity)
  values (p_project_id, v_org, coalesce(p_email_enabled, false), p_min_severity)
  on conflict (project_id) do update set
    email_enabled = excluded.email_enabled,
    min_severity = excluded.min_severity,
    updated_at = now();
end $$;

-- ---------------------------------------------------------------------------
-- Event retention. Deletes events older than the project's retention_days
-- that are NOT referenced by unresolved alerts. Batched; dry-run supported.
-- Returns {scanned, deleted} counts.
-- ---------------------------------------------------------------------------
create or replace function public.purge_project_events(
  p_project_id uuid, p_dry_run boolean default true, p_limit integer default 500
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects%rowtype;
  v_cutoff timestamptz;
  v_ids uuid[];
  v_deleted integer := 0;
begin
  select * into v_project from public.projects where id = p_project_id;
  if not found or not public.is_org_member(v_project.org_id) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  v_cutoff := now() - make_interval(days => v_project.retention_days);

  select coalesce(array_agg(id), '{}') into v_ids from (
    select e.id from public.security_events e
    where e.project_id = p_project_id
      and e.occurred_at < v_cutoff
      and not exists (
        select 1 from public.alerts a
        where a.event_id = e.id
          and a.status in ('open', 'acknowledged')
      )
    order by e.occurred_at
    limit least(greatest(coalesce(p_limit, 500), 1), 5000)
  ) s;

  if not p_dry_run and array_length(v_ids, 1) is not null then
    delete from public.security_events where id = any(v_ids);
    get diagnostics v_deleted = row_count;
  else
    v_deleted := coalesce(array_length(v_ids, 1), 0);
  end if;

  insert into public.audit_log (org_id, project_id, actor_id, action, entity)
  values (v_project.org_id, p_project_id, auth.uid(),
          case when p_dry_run then 'events.retention_dry_run' else 'events.retention_purge' end,
          jsonb_build_object('count', v_deleted, 'cutoff', v_cutoff));

  return jsonb_build_object('dry_run', p_dry_run, 'affected', v_deleted,
                            'cutoff', v_cutoff);
end $$;

-- ---------------------------------------------------------------------------
-- Grants: RPCs are membership-checked inside; revoke default public execute.
-- ---------------------------------------------------------------------------
revoke all on function public.webhook_input_valid(text, text[]) from public, anon;
revoke all on function public.create_webhook(uuid, text, text[]) from public, anon;
revoke all on function public.update_webhook(uuid, text, text[], boolean) from public, anon;
revoke all on function public.delete_webhook(uuid) from public, anon;
revoke all on function public.rotate_webhook_secret(uuid) from public, anon;
revoke all on function public.set_notification_preferences(uuid, boolean, text) from public, anon;
revoke all on function public.purge_project_events(uuid, boolean, integer) from public, anon;
grant execute on function public.create_webhook(uuid, text, text[]) to authenticated;
grant execute on function public.update_webhook(uuid, text, text[], boolean) to authenticated;
grant execute on function public.delete_webhook(uuid) to authenticated;
grant execute on function public.rotate_webhook_secret(uuid) to authenticated;
grant execute on function public.set_notification_preferences(uuid, boolean, text) to authenticated;
grant execute on function public.purge_project_events(uuid, boolean, integer) to authenticated;
