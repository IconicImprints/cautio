-- Phase 5A: detection-rule CRUD and alert status RPCs.
-- Same conventions: security definer, search_path='', membership checks
-- resolved from the resource (never trusted from the caller), audit rows.

-- Shared validator for rule fields. Type is a label, config is inert
-- jsonb — never executed, so arbitrary input cannot become code/SQL.
create or replace function public.detection_rule_input_valid(
  p_name text,
  p_type text,
  p_config jsonb
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(btrim(coalesce(p_name, ''))) between 1 and 80
     and char_length(btrim(coalesce(p_type, ''))) between 1 and 120
     and char_length(coalesce(p_config::text, '')) <= 16384
     and jsonb_typeof(coalesce(p_config, '{}'::jsonb)) = 'object';
$$;

revoke all on function public.detection_rule_input_valid(text, text, jsonb)
  from public, anon;
grant execute on function public.detection_rule_input_valid(text, text, jsonb)
  to authenticated;

create or replace function public.create_detection_rule(
  p_project_id uuid,
  p_name text,
  p_type text,
  p_config jsonb default '{}'::jsonb,
  p_enabled boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org_id uuid;
  v_rule_id uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select p.org_id into v_org_id
  from public.projects p where p.id = p_project_id;
  if v_org_id is null then
    raise exception 'project_not_found' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.org_members om
    where om.org_id = v_org_id and om.user_id = v_uid
  ) then
    raise exception 'not_org_member' using errcode = '42501';
  end if;
  if not public.detection_rule_input_valid(p_name, p_type, p_config) then
    raise exception 'invalid_rule' using errcode = '22023';
  end if;

  insert into public.detection_rules (
    org_id, project_id, name, type, config, enabled, created_by
  )
  values (
    v_org_id, p_project_id, btrim(p_name), btrim(p_type),
    coalesce(p_config, '{}'::jsonb), coalesce(p_enabled, true), v_uid
  )
  returning id into v_rule_id;

  insert into public.audit_logs (
    org_id, project_id, actor_id, action, resource_type, resource_id, details
  )
  values (
    v_org_id, p_project_id, v_uid, 'detection_rule.created',
    'detection_rule', v_rule_id,
    jsonb_build_object('name', btrim(p_name), 'type', btrim(p_type))
  );

  return v_rule_id;
end;
$$;

alter function public.create_detection_rule(uuid, text, text, jsonb, boolean)
  owner to postgres;
revoke all on function public.create_detection_rule(uuid, text, text, jsonb, boolean)
  from public, anon;
grant execute on function public.create_detection_rule(uuid, text, text, jsonb, boolean)
  to authenticated;

create or replace function public.update_detection_rule(
  p_rule_id uuid,
  p_name text,
  p_type text,
  p_config jsonb,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rule public.detection_rules%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_rule from public.detection_rules where id = p_rule_id;
  if not found then
    raise exception 'rule_not_found' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.org_members om
    where om.org_id = v_rule.org_id and om.user_id = v_uid
  ) then
    raise exception 'not_org_member' using errcode = '42501';
  end if;
  if not public.detection_rule_input_valid(p_name, p_type, p_config) then
    raise exception 'invalid_rule' using errcode = '22023';
  end if;

  update public.detection_rules
  set name = btrim(p_name),
      type = btrim(p_type),
      config = coalesce(p_config, '{}'::jsonb),
      enabled = coalesce(p_enabled, v_rule.enabled),
      updated_at = now()
  where id = p_rule_id;

  insert into public.audit_logs (
    org_id, project_id, actor_id, action, resource_type, resource_id
  )
  values (
    v_rule.org_id, v_rule.project_id, v_uid,
    'detection_rule.updated', 'detection_rule', p_rule_id
  );
end;
$$;

alter function public.update_detection_rule(uuid, text, text, jsonb, boolean)
  owner to postgres;
revoke all on function public.update_detection_rule(uuid, text, text, jsonb, boolean)
  from public, anon;
grant execute on function public.update_detection_rule(uuid, text, text, jsonb, boolean)
  to authenticated;

create or replace function public.delete_detection_rule(p_rule_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_rule public.detection_rules%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_rule from public.detection_rules where id = p_rule_id;
  if not found then
    raise exception 'rule_not_found' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.org_members om
    where om.org_id = v_rule.org_id and om.user_id = v_uid
  ) then
    raise exception 'not_org_member' using errcode = '42501';
  end if;

  delete from public.detection_rules where id = p_rule_id;

  insert into public.audit_logs (
    org_id, project_id, actor_id, action, resource_type, resource_id
  )
  values (
    v_rule.org_id, v_rule.project_id, v_uid,
    'detection_rule.deleted', 'detection_rule', p_rule_id
  );
end;
$$;

alter function public.delete_detection_rule(uuid) owner to postgres;
revoke all on function public.delete_detection_rule(uuid) from public, anon;
grant execute on function public.delete_detection_rule(uuid) to authenticated;

-- Alert status transitions (acknowledge / resolve / reopen to open).
create or replace function public.set_alert_status(
  p_alert_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_alert public.alerts%rowtype;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_status not in ('open', 'acknowledged', 'resolved') then
    raise exception 'invalid_alert_status' using errcode = '22023';
  end if;

  select * into v_alert from public.alerts where id = p_alert_id;
  if not found then
    raise exception 'alert_not_found' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.org_members om
    where om.org_id = v_alert.org_id and om.user_id = v_uid
  ) then
    raise exception 'not_org_member' using errcode = '42501';
  end if;

  update public.alerts
  set status = p_status,
      resolved_at = case
        when p_status = 'resolved' then coalesce(resolved_at, now())
        else null
      end
  where id = p_alert_id;

  insert into public.audit_logs (
    org_id, project_id, actor_id, action, resource_type, resource_id, details
  )
  values (
    v_alert.org_id, v_alert.project_id, v_uid,
    'alert.status_changed', 'alert', p_alert_id,
    jsonb_build_object('status', p_status)
  );
end;
$$;

alter function public.set_alert_status(uuid, text) owner to postgres;
revoke all on function public.set_alert_status(uuid, text) from public, anon;
grant execute on function public.set_alert_status(uuid, text) to authenticated;
