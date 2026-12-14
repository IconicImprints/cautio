-- Beta feedback: authenticated users submit bug reports, false positives,
-- feature requests and general feedback. No personal data beyond auth.uid().
create table public.beta_feedback (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations (id) on delete set null,
  project_id uuid references public.projects (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('bug','false_positive','feature','integration','other')),
  message text not null check (char_length(message) between 1 and 4000),
  page text check (page is null or char_length(page) <= 200),
  created_at timestamptz not null default now()
);
create index beta_feedback_created_idx on public.beta_feedback (created_at desc);

alter table public.beta_feedback enable row level security;
alter table public.beta_feedback force row level security;

-- Members can read their own org's feedback; anyone authenticated can insert
-- their own row (user_id forced to auth.uid()).
create policy beta_feedback_select on public.beta_feedback
  for select to authenticated
  using (org_id is null or public.is_org_member(org_id));
create policy beta_feedback_insert on public.beta_feedback
  for insert to authenticated
  with check (user_id = auth.uid());

-- Atomic submit: resolves org/project membership server-side so clients can't
-- attach feedback to orgs they don't belong to.
create or replace function public.submit_beta_feedback(
  p_kind text,
  p_message text,
  p_project_id uuid default null,
  p_page text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_kind not in ('bug','false_positive','feature','integration','other') then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_message is null or char_length(p_message) < 1 or char_length(p_message) > 4000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;

  if p_project_id is not null then
    select org_id into v_org from public.projects where id = p_project_id;
    if v_org is null or not public.is_org_member(v_org) then
      raise exception 'project_not_found' using errcode = 'P0002';
    end if;
  else
    select org_id into v_org from public.org_members where user_id = v_uid limit 1;
  end if;

  insert into public.beta_feedback (org_id, project_id, user_id, kind, message, page)
  values (v_org, p_project_id, v_uid, p_kind, p_message, left(p_page, 200))
  returning id into v_id;
  return v_id;
end $$;

grant execute on function public.submit_beta_feedback(text, text, uuid, text) to authenticated;
