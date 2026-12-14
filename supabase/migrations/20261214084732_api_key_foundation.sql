-- Phase 4: API keys, security events, detection rules, alerts.
-- Same conventions as tenancy_foundation: ENABLE+FORCE RLS, SELECT-only
-- grants to authenticated, all writes via security-definer RPCs.

create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  prefix text not null unique check (char_length(prefix) between 8 and 32),
  secret_hash text not null,
  scopes text[] not null default '{}',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  last_used_at timestamptz
);
create index api_keys_project_id_idx on public.api_keys (project_id);
create index api_keys_org_id_idx on public.api_keys (org_id);

create table public.security_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  api_key_id uuid references public.api_keys (id) on delete set null,
  type text not null check (char_length(btrim(type)) between 1 and 120),
  severity text not null check (severity in ('info', 'warning', 'critical')),
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  source jsonb not null default '{}',
  payload jsonb not null default '{}',
  status text not null default 'pending'
    check (status in ('pending', 'processed', 'failed')),
  dedupe_key text,
  created_at timestamptz not null default now()
);
create index security_events_project_time_idx
  on public.security_events (project_id, occurred_at desc);
create index security_events_org_time_idx
  on public.security_events (org_id, occurred_at desc);
-- Deduplication: one event per (project, dedupe_key) when provided.
create unique index security_events_dedupe_idx
  on public.security_events (project_id, dedupe_key)
  where dedupe_key is not null;

create table public.detection_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid references public.projects (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  type text not null check (char_length(btrim(type)) between 1 and 120),
  config jsonb not null default '{}',
  enabled boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index detection_rules_org_idx on public.detection_rules (org_id);
create index detection_rules_project_idx on public.detection_rules (project_id);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  rule_id uuid references public.detection_rules (id) on delete set null,
  event_id uuid references public.security_events (id) on delete set null,
  severity text not null check (severity in ('info', 'warning', 'critical')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  message text not null default '',
  status text not null default 'open'
    check (status in ('open', 'acknowledged', 'resolved')),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index alerts_org_time_idx on public.alerts (org_id, created_at desc);
create index alerts_project_time_idx on public.alerts (project_id, created_at desc);

-- RLS: enable and force on all four tables.
alter table public.api_keys enable row level security;
alter table public.api_keys force row level security;
alter table public.security_events enable row level security;
alter table public.security_events force row level security;
alter table public.detection_rules enable row level security;
alter table public.detection_rules force row level security;
alter table public.alerts enable row level security;
alter table public.alerts force row level security;

-- Lock down grants (default privileges already revoked for future objects;
-- these tables were created after that change but be explicit anyway).
revoke all on public.api_keys from anon, authenticated;
revoke all on public.security_events from anon, authenticated;
revoke all on public.detection_rules from anon, authenticated;
revoke all on public.alerts from anon, authenticated;

grant select on public.api_keys to authenticated;
grant select on public.security_events to authenticated;
grant select on public.detection_rules to authenticated;
grant select on public.alerts to authenticated;

create policy api_keys_select_member on public.api_keys
  for select to authenticated
  using (public.is_org_member(org_id));

create policy security_events_select_member on public.security_events
  for select to authenticated
  using (public.is_org_member(org_id));

create policy detection_rules_select_member on public.detection_rules
  for select to authenticated
  using (public.is_org_member(org_id));

create policy alerts_select_member on public.alerts
  for select to authenticated
  using (public.is_org_member(org_id));

-- Allowed key scopes. Extend deliberately; unknown scopes are rejected.
create or replace function public.api_key_scopes_valid(p_scopes text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(s = any (array['ingest', 'read']::text[])), true)
  from unnest(coalesce(p_scopes, '{}'::text[])) as t(s);
$$;

revoke all on function public.api_key_scopes_valid(text[]) from public, anon;
grant execute on function public.api_key_scopes_valid(text[]) to authenticated;

-- Create an API key for a project in the caller's org. Returns the secret
-- exactly once; only the bcrypt hash is stored.
create or replace function public.create_api_key(
  p_project_id uuid,
  p_name text,
  p_scopes text[] default '{}',
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org_id uuid;
  v_name text := btrim(p_name);
  v_secret text;
  v_prefix text;
  v_key_id uuid;
  v_hash text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_uid::text || ':apikey'));

  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'invalid_key_name' using errcode = '22023';
  end if;

  if not public.api_key_scopes_valid(p_scopes) then
    raise exception 'invalid_scope' using errcode = '22023';
  end if;

  -- Resolve the project and verify the caller belongs to its org.
  select p.org_id into v_org_id
  from public.projects p
  where p.id = p_project_id;

  if v_org_id is null then
    raise exception 'project_not_found' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.org_members om
    where om.org_id = v_org_id and om.user_id = v_uid
  ) then
    raise exception 'not_org_member' using errcode = '42501';
  end if;

  -- 128-bit random secret, base64url. Format: cau_<43 chars>.
  v_secret := 'cau_' || translate(
    encode(extensions.gen_random_bytes(32), 'base64'),
    '+/=',
    '-_ '
  );
  -- translate maps '=' to ' ' which we then strip.
  v_secret := replace(v_secret, ' ', '');
  v_prefix := left(v_secret, 12);
  v_hash := extensions.crypt(v_secret, extensions.gen_salt('bf', 10));

  insert into public.api_keys (
    org_id, project_id, name, prefix, secret_hash, scopes,
    created_by, expires_at
  )
  values (
    v_org_id, p_project_id, v_name, v_prefix, v_hash,
    coalesce(p_scopes, '{}'), v_uid, p_expires_at
  )
  returning id into v_key_id;

  insert into public.audit_logs (
    org_id, project_id, actor_id, action, resource_type, resource_id, details
  )
  values (
    v_org_id, p_project_id, v_uid, 'api_key.created', 'api_key', v_key_id,
    jsonb_build_object('name', v_name, 'prefix', v_prefix)
  );

  return jsonb_build_object(
    'id', v_key_id,
    'name', v_name,
    'prefix', v_prefix,
    'secret', v_secret,
    'scopes', coalesce(p_scopes, '{}'::text[]),
    'expires_at', p_expires_at
  );
end;
$$;

alter function public.create_api_key(uuid, text, text[], timestamptz)
  owner to postgres;
revoke all on function public.create_api_key(uuid, text, text[], timestamptz)
  from public, anon;
grant execute on function public.create_api_key(uuid, text, text[], timestamptz)
  to authenticated;

-- Revoke a key. Membership in the key's org is enforced inside the RPC.
create or replace function public.revoke_api_key(p_key_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select org_id into v_org_id from public.api_keys where id = p_key_id;
  if v_org_id is null then
    raise exception 'key_not_found' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.org_members om
    where om.org_id = v_org_id and om.user_id = v_uid
  ) then
    raise exception 'not_org_member' using errcode = '42501';
  end if;

  update public.api_keys
  set revoked_at = coalesce(revoked_at, now())
  where id = p_key_id;

  insert into public.audit_logs (
    org_id, actor_id, action, resource_type, resource_id
  )
  values (
    v_org_id, v_uid, 'api_key.revoked', 'api_key', p_key_id
  );
end;
$$;

alter function public.revoke_api_key(uuid) owner to postgres;
revoke all on function public.revoke_api_key(uuid) from public, anon;
grant execute on function public.revoke_api_key(uuid) to authenticated;

-- Validate an API key for ingestion. Executable by anon (machine callers
-- use the publishable key). Returns nothing for any failure — invalid,
-- revoked, and expired are indistinguishable.
create or replace function public.validate_api_key(
  p_prefix text,
  p_secret text
)
returns table (
  key_id uuid,
  org_id uuid,
  project_id uuid,
  scopes text[]
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.api_keys%rowtype;
begin
  select * into v_key
  from public.api_keys
  where prefix = p_prefix;

  if not found
     or v_key.revoked_at is not null
     or (v_key.expires_at is not null and v_key.expires_at <= now())
     or p_secret is null
     or extensions.crypt(p_secret, v_key.secret_hash) <> v_key.secret_hash
  then
    return;
  end if;

  -- Throttle last_used_at writes to once per minute.
  if v_key.last_used_at is null
     or v_key.last_used_at < now() - interval '60 seconds' then
    update public.api_keys
    set last_used_at = now()
    where id = v_key.id;
  end if;

  return query
  select v_key.id, v_key.org_id, v_key.project_id, v_key.scopes;
end;
$$;

alter function public.validate_api_key(text, text) owner to postgres;
revoke all on function public.validate_api_key(text, text) from public;
grant execute on function public.validate_api_key(text, text)
  to anon, authenticated;

-- Ingest one security event. The key is re-validated inside the RPC so a
-- caller cannot forge project/org attribution. Returns the event id, or
-- null for invalid keys and duplicate dedupe_keys.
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

  select k.id, k.org_id, k.project_id, k.scopes into v_key
  from public.validate_api_key(p_prefix, p_secret) k;

  if v_key.id is null then
    return null;
  end if;

  if not ('ingest' = any (v_key.scopes)) then
    return null;
  end if;

  begin
    insert into public.security_events (
      org_id, project_id, api_key_id, type, severity,
      occurred_at, source, payload, dedupe_key
    )
    values (
      v_key.org_id, v_key.project_id, v_key.id, v_type, p_severity,
      coalesce(p_occurred_at, now()),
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
