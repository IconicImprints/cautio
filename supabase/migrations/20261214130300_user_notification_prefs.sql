-- Per-user notification preferences, scoped to a project. Users manage
-- only their own row; the worker reads all rows for delivery decisions.
create table public.user_notification_preferences (
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  email_enabled boolean not null default true,
  min_severity text not null default 'warning'
    check (min_severity in ('info', 'warning', 'critical')),
  updated_at timestamptz not null default now(),
  primary key (user_id, project_id)
);
alter table public.user_notification_preferences enable row level security;
alter table public.user_notification_preferences force row level security;
revoke all on public.user_notification_preferences from anon, authenticated;
grant select, insert, update on public.user_notification_preferences to authenticated;

-- Users see only their own preferences.
create policy user_notif_prefs_own on public.user_notification_preferences
  for select to authenticated using (user_id = auth.uid());
create policy user_notif_prefs_insert_own on public.user_notification_preferences
  for insert to authenticated with check (user_id = auth.uid());
create policy user_notif_prefs_update_own on public.user_notification_preferences
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Upsert helper keeps org_id consistent and membership-checked.
create or replace function public.set_user_notification_pref(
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
  insert into public.user_notification_preferences
    (user_id, project_id, org_id, email_enabled, min_severity)
  values (auth.uid(), p_project_id, v_org,
          coalesce(p_email_enabled, true), p_min_severity)
  on conflict (user_id, project_id) do update set
    email_enabled = excluded.email_enabled,
    min_severity = excluded.min_severity,
    updated_at = now();
end $$;

revoke all on function public.set_user_notification_pref(uuid, boolean, text) from public, anon;
grant execute on function public.set_user_notification_pref(uuid, boolean, text) to authenticated;
