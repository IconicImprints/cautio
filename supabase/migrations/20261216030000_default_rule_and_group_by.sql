-- Pass 4: guided detection rules.
-- 1. event_threshold gains an optional `group_by` dotted path (source.* or
--    payload.*) so a rule can fire per entity (same user / same IP) instead
--    of only project-wide. Write-time validation extended to match.
-- 2. create_project seeds one default rule, "Repeated failed logins, 5 in
--    10 minutes", so every new project detects the canonical pattern out of
--    the box. Existing projects without any rule are backfilled.

-- 1a. Allow 'group_by' on event_threshold and validate it like `field`.
create or replace function public.detection_rule_config_valid(
  p_type text,
  p_config jsonb
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_keys text[];
  v_threshold numeric;
  v_window numeric;
  v_severity text;
  v_event_type text;
  v_field text;
  v_group_by text;
begin
  if p_type not in ('event_threshold', 'distinct_field_threshold') then
    return false;
  end if;
  if jsonb_typeof(coalesce(p_config, '{}'::jsonb)) <> 'object' then
    return false;
  end if;

  -- Allowlisted keys only.
  select coalesce(array_agg(k order by k), '{}'::text[]) into v_keys
  from jsonb_object_keys(coalesce(p_config, '{}'::jsonb)) as k;
  if p_type = 'event_threshold' then
    if exists (select 1 from unnest(v_keys) k
               where k not in ('event_type','window_minutes','threshold','severity','group_by')) then
      return false;
    end if;
    if p_config ? 'group_by' then
      if jsonb_typeof(p_config -> 'group_by') <> 'string' then
        return false;
      end if;
      v_group_by := p_config ->> 'group_by';
      if v_group_by !~ '^[a-zA-Z0-9_.]{1,120}$'
         or v_group_by !~ '^(source|payload)\.' then
        return false;
      end if;
    end if;
  else
    if exists (select 1 from unnest(v_keys) k
               where k not in ('event_type','window_minutes','threshold','severity','field')) then
      return false;
    end if;
    v_field := p_config ->> 'field';
    if v_field is null
       or v_field !~ '^[a-zA-Z0-9_.]{1,120}$'
       or v_field !~ '^(source|payload)\.' then
      return false;
    end if;
  end if;

  if p_config ? 'threshold' then
    if jsonb_typeof(p_config -> 'threshold') <> 'number' then
      return false;
    end if;
    v_threshold := (p_config ->> 'threshold')::numeric;
    if v_threshold <> trunc(v_threshold) or v_threshold < 2 or v_threshold > 1000 then
      return false;
    end if;
  end if;

  if p_config ? 'window_minutes' then
    if jsonb_typeof(p_config -> 'window_minutes') <> 'number' then
      return false;
    end if;
    v_window := (p_config ->> 'window_minutes')::numeric;
    if v_window <> trunc(v_window) or v_window < 1 or v_window > 1440 then
      return false;
    end if;
  end if;

  if p_config ? 'severity' then
    if jsonb_typeof(p_config -> 'severity') <> 'string' then
      return false;
    end if;
    v_severity := p_config ->> 'severity';
    if v_severity not in ('info', 'warning', 'critical') then
      return false;
    end if;
  end if;

  if p_config ? 'event_type' then
    if jsonb_typeof(p_config -> 'event_type') <> 'string' then
      return false;
    end if;
    v_event_type := p_config ->> 'event_type';
    if v_event_type !~ '^[a-zA-Z0-9_.:-]{1,120}$' then
      return false;
    end if;
  end if;

  return true;
end;
$$;

revoke all on function public.detection_rule_config_valid(text, jsonb)
  from public, anon;
grant execute on function public.detection_rule_config_valid(text, jsonb)
  to authenticated;

-- 1b. Default rule for new projects. Same body as
-- 20261214180000_restore_email_verification_guard.sql plus the seeded rule.
create or replace function public.create_project(p_name text, p_environment text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email_confirmed timestamptz;
  v_org_id uuid;
  v_name text := btrim(p_name);
  v_project_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Serialize concurrent calls per user.
  perform pg_advisory_xact_lock(hashtext(v_uid::text));

  select email_confirmed_at into v_email_confirmed
  from auth.users
  where id = v_uid;

  if v_email_confirmed is null then
    raise exception 'email_not_confirmed' using errcode = '28000';
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'invalid_project_name' using errcode = '22023';
  end if;

  if p_environment not in ('production', 'staging', 'development') then
    raise exception 'invalid_environment' using errcode = '22023';
  end if;

  select om.org_id into v_org_id
  from public.org_members om
  where om.user_id = v_uid
  limit 1;

  if v_org_id is null then
    insert into public.organizations (name, created_by)
    values ('My workspace', v_uid)
    returning id into v_org_id;

    insert into public.org_members (org_id, user_id, role)
    values (v_org_id, v_uid, 'owner');

    insert into public.audit_logs (org_id, actor_id, action, resource_type, resource_id, details)
    values (
      v_org_id,
      v_uid,
      'workspace.created',
      'organization',
      v_org_id,
      jsonb_build_object('name', 'My workspace')
    );
  end if;

  if (select count(*) from public.projects where org_id = v_org_id) >= 5 then
    raise exception 'project_limit_reached' using errcode = '54000';
  end if;

  begin
    insert into public.projects (org_id, name, environment)
    values (v_org_id, v_name, p_environment)
    returning id into v_project_id;
  exception
    when unique_violation then
      raise exception 'project_name_taken' using errcode = '23505';
  end;

  -- Default detection rule: alert on 5+ auth.login_failed events within
  -- 10 minutes sharing the same source IP (brute-force / credential
  -- stuffing pattern). Editable like any other rule.
  insert into public.detection_rules
    (org_id, project_id, name, type, config, enabled, created_by)
  values (
    v_org_id,
    v_project_id,
    'Repeated failed logins, 5 in 10 minutes',
    'event_threshold',
    '{"event_type":"auth.login_failed","threshold":5,"window_minutes":10,"severity":"warning","group_by":"payload.ip"}'::jsonb,
    true,
    v_uid
  );

  insert into public.audit_logs (org_id, project_id, actor_id, action, resource_type, resource_id, details)
  values (
    v_org_id,
    v_project_id,
    v_uid,
    'project.created',
    'project',
    v_project_id,
    jsonb_build_object('name', v_name, 'environment', p_environment)
  );

  return v_project_id;
end;
$$;

alter function public.create_project(text, text) owner to postgres;
revoke all on function public.create_project(text, text) from public, anon;
grant execute on function public.create_project(text, text) to authenticated;

-- 2. Backfill: every existing project with zero rules gets the default.
insert into public.detection_rules
  (org_id, project_id, name, type, config, enabled)
select p.org_id, p.id,
       'Repeated failed logins, 5 in 10 minutes',
       'event_threshold',
       '{"event_type":"auth.login_failed","threshold":5,"window_minutes":10,"severity":"warning","group_by":"payload.ip"}'::jsonb,
       true
from public.projects p
where not exists (
  select 1 from public.detection_rules r where r.project_id = p.id
);
