-- The dev project has a remote-only migration (20261214170000) that is not in
-- this repo; it redefined public.create_project without the email
-- verification guard. Repo migration 20261214074839 already contains the
-- guarded definition, so fresh environments are correct — this migration
-- restores the guard on databases where the drifted version was applied.
-- Applied migrations are never edited; fixes ship as new migrations.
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
