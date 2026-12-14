-- Allow the service role (worker/scripts) to run retention purges, and add a
-- retention-days setter. Authenticated members keep their existing path.

create or replace function public.purge_project_events(
  p_project_id uuid, p_dry_run boolean default true, p_limit integer default 500
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects%rowtype;
  v_cutoff timestamptz;
  v_ids uuid[];
  v_deleted integer := 0;
begin
  select * into v_project from public.projects where id = p_project_id;
  if not found
     or not (public.is_org_member(v_project.org_id) or auth.role() = 'service_role') then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  v_cutoff := now() - make_interval(days => v_project.retention_days);

  select coalesce(array_agg(id), '{}') into v_ids from (
    select e.id from public.security_events e
    where e.project_id = p_project_id
      and e.occurred_at < v_cutoff
      and not exists (
        select 1 from public.alerts a
        where a.event_id = e.id
          and a.status in ('open', 'acknowledged')
      )
    order by e.occurred_at
    limit least(greatest(coalesce(p_limit, 500), 1), 5000)
  ) s;

  if not p_dry_run and array_length(v_ids, 1) is not null then
    delete from public.security_events where id = any(v_ids);
    get diagnostics v_deleted = row_count;
  else
    v_deleted := coalesce(array_length(v_ids, 1), 0);
  end if;

  -- Audit only for user-initiated calls; service-role batch purges would
  -- flood the log. The run itself is still observable via worker_runs.
  if auth.role() is distinct from 'service_role' then
    insert into public.audit_logs (org_id, project_id, actor_id, action, resource_type, resource_id, details)
    values (v_project.org_id, p_project_id, auth.uid(),
            case when p_dry_run then 'events.retention_dry_run' else 'events.retention_purge' end,
            'project', p_project_id,
            jsonb_build_object('count', v_deleted, 'cutoff', v_cutoff));
  end if;

  return jsonb_build_object('dry_run', p_dry_run, 'affected', v_deleted,
                            'cutoff', v_cutoff);
end $$;

create or replace function public.set_project_retention(
  p_project_id uuid, p_retention_days integer
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  select org_id into v_org from public.projects where id = p_project_id;
  if not found or not public.is_org_member(v_org) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  if p_retention_days is null or p_retention_days < 7 or p_retention_days > 3650 then
    raise exception 'invalid_retention' using errcode = '22023';
  end if;
  update public.projects set retention_days = p_retention_days, updated_at = now()
  where id = p_project_id;
  insert into public.audit_logs (org_id, project_id, actor_id, action, resource_type, resource_id, details)
  values (v_org, p_project_id, auth.uid(), 'project.retention_updated', 'project', p_project_id,
          jsonb_build_object('retention_days', p_retention_days));
end $$;

revoke all on function public.set_project_retention(uuid, integer) from public, anon;
grant execute on function public.set_project_retention(uuid, integer) to authenticated;
