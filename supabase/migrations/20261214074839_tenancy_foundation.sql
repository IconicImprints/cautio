-- Tenancy foundation: organizations, memberships, projects, audit log.
-- Clients get SELECT-only via RLS; all writes go through security-definer RPCs.

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.org_members (
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user_id_idx on public.org_members (user_id);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  environment text not null check (environment in ('production', 'staging', 'development')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_event_at timestamptz
);
create index projects_org_id_idx on public.projects (org_id);
create unique index projects_org_name_lower_idx on public.projects (org_id, lower(name));

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_org_created_idx on public.audit_logs (org_id, created_at desc);

-- Row Level Security: enable AND force on all four tables.
alter table public.organizations enable row level security;
alter table public.organizations force row level security;
alter table public.org_members enable row level security;
alter table public.org_members force row level security;
alter table public.projects enable row level security;
alter table public.projects force row level security;
alter table public.audit_logs enable row level security;
alter table public.audit_logs force row level security;

-- Supabase grants broad default privileges; lock the tables down explicitly.
revoke all on public.organizations from anon, authenticated;
revoke all on public.org_members from anon, authenticated;
revoke all on public.projects from anon, authenticated;
revoke all on public.audit_logs from anon, authenticated;

grant select on public.organizations to authenticated;
grant select on public.org_members to authenticated;
grant select on public.projects to authenticated;
grant select on public.audit_logs to authenticated;

-- Future tables/functions must not inherit broad default privileges.
alter default privileges in schema public
  revoke all on tables from anon, authenticated;
alter default privileges in schema public
  revoke all on functions from anon, authenticated;

-- Membership check used by SELECT policies. Security definer so it can read
-- org_members regardless of the caller's own row visibility.
create or replace function public.is_org_member(p_org_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.org_members
    where org_id = p_org_id
      and user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_org_member(uuid) from public, anon;
grant execute on function public.is_org_member(uuid) to authenticated;

-- SELECT-only policies for authenticated users.
create policy organizations_select_member on public.organizations
  for select to authenticated
  using (public.is_org_member(id));

create policy org_members_select_self on public.org_members
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy projects_select_member on public.projects
  for select to authenticated
  using (public.is_org_member(org_id));

create policy audit_logs_select_member on public.audit_logs
  for select to authenticated
  using (public.is_org_member(org_id));

-- First-project creation. The caller's org is resolved server-side; the
-- function never accepts an org id, so it cannot target another tenant.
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
