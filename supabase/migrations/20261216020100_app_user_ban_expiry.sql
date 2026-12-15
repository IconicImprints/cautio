-- Flip expired temporary bans back to active, project-scoped. Called by the
-- dashboard before listing users so the stored status matches what the
-- status endpoint reports (which already compares banned_until to now()).
create or replace function public.expire_app_user_bans(p_project_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org_id uuid;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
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

  update public.app_users
  set status = 'active', banned_until = null, ban_reason = null,
      updated_at = now()
  where project_id = p_project_id
    and status = 'banned'
    and banned_until is not null
    and banned_until <= now();

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

alter function public.expire_app_user_bans(uuid) owner to postgres;
revoke all on function public.expire_app_user_bans(uuid) from public, anon;
grant execute on function public.expire_app_user_bans(uuid) to authenticated;
