-- Pass 3: synced users, moderation (ban / temp ban / unban / note) and the
-- enforcement read path. Conventions match earlier migrations: ENABLE+FORCE
-- RLS, SELECT-only grants to authenticated, writes via security-definer RPCs
-- with membership checks, empty search_path.
--
-- Bans are recorded state only: the developer's server asks Cautio "is this
-- user banned?" and enforces the answer itself. Cautio cannot block anyone.

create table public.app_users (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  external_id text not null
    check (char_length(btrim(external_id)) between 1 and 200),
  email text check (email is null or char_length(email) between 3 and 320),
  status text not null default 'active'
    check (status in ('active', 'banned')),
  -- null with status='banned' means permanent; otherwise the ban expires at
  -- this instant (compared to now() at read time — no cron).
  banned_until timestamptz,
  ban_reason text
    check (ban_reason is null or char_length(ban_reason) between 1 and 500),
  notes text check (notes is null or char_length(notes) between 1 and 500),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, external_id)
);
create index app_users_project_email_idx
  on public.app_users (project_id, email);
create index app_users_org_idx on public.app_users (org_id);

create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  app_user_id uuid not null references public.app_users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('ban', 'temp_ban', 'unban', 'note')),
  reason text check (reason is null or char_length(reason) between 1 and 500),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index moderation_actions_project_time_idx
  on public.moderation_actions (project_id, created_at desc);
create index moderation_actions_user_idx
  on public.moderation_actions (app_user_id, created_at desc);

alter table public.app_users enable row level security;
alter table public.app_users force row level security;
alter table public.moderation_actions enable row level security;
alter table public.moderation_actions force row level security;

revoke all on public.app_users from anon, authenticated;
revoke all on public.moderation_actions from anon, authenticated;

grant select on public.app_users to authenticated;
grant select on public.moderation_actions to authenticated;

create policy app_users_select_member on public.app_users
  for select to authenticated
  using (public.is_org_member(org_id));

create policy moderation_actions_select_member on public.moderation_actions
  for select to authenticated
  using (public.is_org_member(org_id));

-- Effective ban state: a stored 'banned' row whose banned_until has passed
-- reads as active. Permanent bans have banned_until null.
create or replace function public.app_user_is_banned(
  p_status text,
  p_banned_until timestamptz
)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_status = 'banned'
     and (p_banned_until is null or p_banned_until > now());
$$;

revoke all on function public.app_user_is_banned(text, timestamptz)
  from public, anon;
grant execute on function public.app_user_is_banned(text, timestamptz)
  to authenticated;

-- Upsert the app user referenced by an ingested event. Called only from
-- ingest_event (security definer); user id/email are extracted from the
-- event payload. Never fails ingestion: bad/missing ids are skipped.
create or replace function public.sync_app_user_from_event(
  p_org_id uuid,
  p_project_id uuid,
  p_payload jsonb,
  p_seen_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_external text;
  v_email text;
begin
  v_external := nullif(btrim(coalesce(
    p_payload->>'user_id',
    p_payload->>'userId',
    p_payload->'user'->>'id',
    ''
  )), '');
  if v_external is null then
    return;
  end if;
  -- Truncate rather than reject: a malformed user id must never fail
  -- event ingestion.
  v_external := left(v_external, 200);

  v_email := nullif(btrim(coalesce(
    p_payload->>'email',
    p_payload->>'user_email',
    p_payload->'user'->>'email',
    ''
  )), '');
  if v_email is not null and char_length(v_email) > 320 then
    v_email := null;
  end if;

  insert into public.app_users (
    org_id, project_id, external_id, email, first_seen, last_seen
  )
  values (
    p_org_id, p_project_id, v_external, v_email, p_seen_at, p_seen_at
  )
  on conflict (project_id, external_id) do update set
    last_seen = greatest(public.app_users.last_seen, excluded.last_seen),
    first_seen = least(public.app_users.first_seen, excluded.first_seen),
    email = coalesce(excluded.email, public.app_users.email),
    updated_at = now();
end;
$$;

revoke all on function public.sync_app_user_from_event(uuid, uuid, jsonb, timestamptz)
  from public, anon, authenticated;

-- ingest_event: identical to 20261215040000 (including the occurred_at
-- clamp) plus the app-user upsert after a successful insert.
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

  perform public.sync_app_user_from_event(
    v_key.org_id, v_key.project_id, coalesce(p_payload, '{}'::jsonb), v_occurred
  );

  return v_event_id;
end;
$$;

alter function public.ingest_event(text, text, text, text, jsonb, jsonb, text, timestamptz)
  owner to postgres;
revoke all on function public.ingest_event(text, text, text, text, jsonb, jsonb, text, timestamptz)
  from public;
grant execute on function public.ingest_event(text, text, text, text, jsonb, jsonb, text, timestamptz)
  to anon, authenticated;

-- Ban / temp-ban / unban / note, called from the dashboard. Membership is
-- verified through the project's org; cross-tenant calls fail as
-- project_not_found. Serialized per (project, external_id).
create or replace function public.set_user_ban(
  p_project_id uuid,
  p_external_id text,
  p_action text,
  p_reason text default null,
  p_expires_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org_id uuid;
  v_user public.app_users%rowtype;
  v_external text := btrim(coalesce(p_external_id, ''));
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_action text := btrim(coalesce(p_action, ''));
  v_audit_action text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if char_length(v_external) < 1 or char_length(v_external) > 200 then
    raise exception 'invalid_external_id' using errcode = '22023';
  end if;
  if v_action not in ('ban', 'temp_ban', 'unban') then
    raise exception 'invalid_action' using errcode = '22023';
  end if;

  select p.org_id into v_org_id
  from public.projects p
  where p.id = p_project_id;

  if v_org_id is null or not exists (
    select 1 from public.org_members om
    where om.org_id = v_org_id and om.user_id = v_uid
  ) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(
    hashtext(p_project_id::text || ':' || v_external)
  );

  select * into v_user
  from public.app_users
  where project_id = p_project_id and external_id = v_external;

  if not found then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  if v_action in ('ban', 'temp_ban') then
    if v_reason is null or char_length(v_reason) > 500 then
      raise exception 'invalid_reason' using errcode = '22023';
    end if;
  elsif v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;

  if v_action = 'temp_ban' then
    if p_expires_at is null
       or p_expires_at <= now()
       or p_expires_at > now() + interval '365 days' then
      raise exception 'invalid_expires_at' using errcode = '22023';
    end if;
  end if;

  if v_action = 'ban' then
    update public.app_users
    set status = 'banned', banned_until = null, ban_reason = v_reason,
        updated_at = now()
    where id = v_user.id;
    v_audit_action := 'user.banned';
  elsif v_action = 'temp_ban' then
    update public.app_users
    set status = 'banned', banned_until = p_expires_at,
        ban_reason = v_reason, updated_at = now()
    where id = v_user.id;
    v_audit_action := 'user.temp_banned';
  else
    update public.app_users
    set status = 'active', banned_until = null, ban_reason = null,
        updated_at = now()
    where id = v_user.id;
    v_audit_action := 'user.unbanned';
  end if;

  insert into public.moderation_actions (
    org_id, project_id, app_user_id, actor_id, action, reason, expires_at
  )
  values (
    v_org_id, p_project_id, v_user.id, v_uid, v_action, v_reason,
    case when v_action = 'temp_ban' then p_expires_at else null end
  );

  insert into public.audit_logs (
    org_id, project_id, actor_id, action, resource_type, resource_id, details
  )
  values (
    v_org_id, p_project_id, v_uid, v_audit_action, 'app_user', v_user.id,
    jsonb_build_object(
      'external_id', v_external,
      'reason', v_reason,
      'expires_at', case when v_action = 'temp_ban' then p_expires_at else null end
    )
  );
end;
$$;

alter function public.set_user_ban(uuid, text, text, text, timestamptz)
  owner to postgres;
revoke all on function public.set_user_ban(uuid, text, text, text, timestamptz)
  from public, anon;
grant execute on function public.set_user_ban(uuid, text, text, text, timestamptz)
  to authenticated;

-- Attach or replace the free-text moderation note on a user. History is
-- kept in moderation_actions.
create or replace function public.set_user_note(
  p_project_id uuid,
  p_external_id text,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org_id uuid;
  v_user public.app_users%rowtype;
  v_external text := btrim(coalesce(p_external_id, ''));
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if char_length(v_external) < 1 or char_length(v_external) > 200 then
    raise exception 'invalid_external_id' using errcode = '22023';
  end if;
  if v_note is null or char_length(v_note) > 500 then
    raise exception 'invalid_note' using errcode = '22023';
  end if;

  select p.org_id into v_org_id
  from public.projects p
  where p.id = p_project_id;

  if v_org_id is null or not exists (
    select 1 from public.org_members om
    where om.org_id = v_org_id and om.user_id = v_uid
  ) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(
    hashtext(p_project_id::text || ':' || v_external)
  );

  select * into v_user
  from public.app_users
  where project_id = p_project_id and external_id = v_external;

  if not found then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;

  update public.app_users
  set notes = v_note, updated_at = now()
  where id = v_user.id;

  insert into public.moderation_actions (
    org_id, project_id, app_user_id, actor_id, action, reason
  )
  values (
    v_org_id, p_project_id, v_user.id, v_uid, 'note', v_note
  );

  insert into public.audit_logs (
    org_id, project_id, actor_id, action, resource_type, resource_id, details
  )
  values (
    v_org_id, p_project_id, v_uid, 'user.noted', 'app_user', v_user.id,
    jsonb_build_object('external_id', v_external)
  );
end;
$$;

alter function public.set_user_note(uuid, text, text)
  owner to postgres;
revoke all on function public.set_user_note(uuid, text, text)
  from public, anon;
grant execute on function public.set_user_note(uuid, text, text)
  to authenticated;

-- Enforcement read for API-key callers: is this external user banned?
-- Unknown users report active/known=false. Temp bans expire at read time.
-- Returns null for an invalid key (route distinguishes via validate_api_key,
-- same pattern as ingest_event).
create or replace function public.get_user_status(
  p_prefix text,
  p_secret text,
  p_external_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key record;
  v_external text := btrim(coalesce(p_external_id, ''));
  v_user public.app_users%rowtype;
  v_banned boolean;
begin
  if char_length(v_external) < 1 or char_length(v_external) > 200 then
    raise exception 'invalid_external_id' using errcode = '22023';
  end if;

  select k.key_id, k.org_id, k.project_id, k.scopes into v_key
  from public.validate_api_key(p_prefix, p_secret) k;

  if v_key.key_id is null then
    return null;
  end if;
  if not ('ingest' = any (v_key.scopes)) then
    raise exception 'insufficient_scope' using errcode = '42501';
  end if;

  select * into v_user
  from public.app_users
  where project_id = v_key.project_id and external_id = v_external;

  if not found then
    return jsonb_build_object(
      'external_id', v_external,
      'status', 'active',
      'banned_until', null,
      'reason', null,
      'known', false
    );
  end if;

  v_banned := public.app_user_is_banned(v_user.status, v_user.banned_until);

  return jsonb_build_object(
    'external_id', v_user.external_id,
    'status', case when v_banned then 'banned' else 'active' end,
    'banned_until', v_user.banned_until,
    'reason', v_user.ban_reason,
    'known', true
  );
end;
$$;

alter function public.get_user_status(text, text, text) owner to postgres;
revoke all on function public.get_user_status(text, text, text) from public;
grant execute on function public.get_user_status(text, text, text)
  to anon, authenticated;

-- Explicit user sync from the developer's server (no event required).
create or replace function public.sync_app_user(
  p_prefix text,
  p_secret text,
  p_external_id text,
  p_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key record;
  v_external text := btrim(coalesce(p_external_id, ''));
  v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_user public.app_users%rowtype;
  v_banned boolean;
begin
  if char_length(v_external) < 1 or char_length(v_external) > 200 then
    raise exception 'invalid_external_id' using errcode = '22023';
  end if;
  if v_email is not null and char_length(v_email) > 320 then
    raise exception 'invalid_email' using errcode = '22023';
  end if;

  select k.key_id, k.org_id, k.project_id, k.scopes into v_key
  from public.validate_api_key(p_prefix, p_secret) k;

  if v_key.key_id is null then
    return null;
  end if;
  if not ('ingest' = any (v_key.scopes)) then
    raise exception 'insufficient_scope' using errcode = '42501';
  end if;

  insert into public.app_users (
    org_id, project_id, external_id, email, first_seen, last_seen
  )
  values (
    v_key.org_id, v_key.project_id, v_external, v_email, now(), now()
  )
  on conflict (project_id, external_id) do update set
    last_seen = greatest(public.app_users.last_seen, now()),
    first_seen = least(public.app_users.first_seen, now()),
    email = coalesce(excluded.email, public.app_users.email),
    updated_at = now()
  returning * into v_user;

  v_banned := public.app_user_is_banned(v_user.status, v_user.banned_until);

  return jsonb_build_object(
    'external_id', v_user.external_id,
    'status', case when v_banned then 'banned' else 'active' end,
    'banned_until', v_user.banned_until,
    'reason', v_user.ban_reason,
    'known', true
  );
end;
$$;

alter function public.sync_app_user(text, text, text, text) owner to postgres;
revoke all on function public.sync_app_user(text, text, text, text) from public;
grant execute on function public.sync_app_user(text, text, text, text)
  to anon, authenticated;
