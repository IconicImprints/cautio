-- webhooks.created_by had no ON DELETE action, which would block
-- auth.users deletion for users who created webhooks in shared orgs.
alter table public.webhooks
  drop constraint webhooks_created_by_fkey,
  add constraint webhooks_created_by_fkey
    foreign key (created_by) references auth.users (id) on delete set null;

-- Project rename/delete and account deletion. All writes stay behind
-- security-definer RPCs with membership checks; RLS remains SELECT-only.

-- Rename a project. Any org member may rename (org_members only has the
-- 'owner' role today). Same validation as create_project; audit row kept.
create or replace function public.rename_project(
  p_project_id uuid,
  p_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org_id uuid;
  v_name text := btrim(p_name);
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select p.org_id into v_org_id
  from public.projects p where p.id = p_project_id;
  if v_org_id is null or not public.is_org_member(v_org_id) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;

  if char_length(v_name) < 1 or char_length(v_name) > 60 then
    raise exception 'invalid_project_name' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.projects
    where org_id = v_org_id and lower(name) = lower(v_name) and id <> p_project_id
  ) then
    raise exception 'project_name_taken' using errcode = '23505';
  end if;

  update public.projects
  set name = v_name, updated_at = now()
  where id = p_project_id;

  insert into public.audit_logs (org_id, project_id, actor_id, action, resource_type, resource_id, details)
  values (v_org_id, p_project_id, v_uid, 'project.rename', 'project', p_project_id,
          jsonb_build_object('name', v_name));
end;
$$;

revoke all on function public.rename_project(uuid, text) from public, anon;
grant execute on function public.rename_project(uuid, text) to authenticated;

-- Delete a project. Cascades remove events, keys, rules, webhooks,
-- alerts, prefs and deliveries. The audit row survives with project_id
-- set null by the FK.
create or replace function public.delete_project(p_project_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org_id uuid;
  v_name text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select p.org_id, p.name into v_org_id, v_name
  from public.projects p where p.id = p_project_id;
  if v_org_id is null or not public.is_org_member(v_org_id) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;

  insert into public.audit_logs (org_id, project_id, actor_id, action, resource_type, resource_id, details)
  values (v_org_id, p_project_id, v_uid, 'project.delete', 'project', p_project_id,
          jsonb_build_object('name', v_name));

  delete from public.projects where id = p_project_id;
end;
$$;

revoke all on function public.delete_project(uuid) from public, anon;
grant execute on function public.delete_project(uuid) to authenticated;

-- Delete the caller's account. Removes every membership; deletes
-- organizations where the caller is the sole member (all their data
-- cascades, including audit rows for those orgs); then removes the
-- auth.users row. Orgs with other members keep those members' data.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org record;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Orgs where this user is the only member: delete entirely.
  for v_org in
    select om.org_id
    from public.org_members om
    where om.user_id = v_uid
      and not exists (
        select 1 from public.org_members other
        where other.org_id = om.org_id and other.user_id <> v_uid
      )
  loop
    delete from public.organizations where id = v_org.org_id;
  end loop;

  -- Remaining memberships (shared orgs): drop only this user's row.
  delete from public.org_members where user_id = v_uid;

  -- beta_feedback.user_id / created_by references are ON DELETE SET NULL;
  -- org_id/project_id already nulled by the org/project cascades above.
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
