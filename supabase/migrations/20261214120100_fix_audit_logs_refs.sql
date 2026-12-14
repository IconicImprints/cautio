-- Fix audit_log -> audit_logs column names in Phase 6 notification RPCs.

create or replace function public.create_webhook(
  p_project_id uuid, p_url text, p_events text[] default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_project public.projects%rowtype;
  v_id uuid;
  v_secret text;
begin
  select * into v_project from public.projects where id = p_project_id;
  if not found or not public.is_org_member(v_project.org_id) then
    raise exception 'project_not_found' using errcode = 'P0002';
  end if;
  if not public.webhook_input_valid(p_url, p_events) then
    raise exception 'invalid_webhook' using errcode = '22023';
  end if;
  v_secret := 'whsec_' || encode(extensions.gen_random_bytes(24), 'base64');
  insert into public.webhooks (org_id, project_id, url, secret, events, created_by)
  values (v_project.org_id, p_project_id, p_url, v_secret,
          coalesce(p_events, array['alert.created']::text[]), auth.uid())
  returning id into v_id;
  insert into public.audit_logs (org_id, project_id, actor_id, action, resource_type, resource_id, details)
  values (v_project.org_id, p_project_id, auth.uid(), 'webhook.created', 'webhook', v_id,
          jsonb_build_object('url', p_url));
  return jsonb_build_object('id', v_id, 'secret', v_secret);
end $$;

create or replace function public.delete_webhook(p_webhook_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_hook public.webhooks%rowtype;
begin
  select * into v_hook from public.webhooks where id = p_webhook_id;
  if not found or not public.is_org_member(v_hook.org_id) then
    raise exception 'webhook_not_found' using errcode = 'P0002';
  end if;
  delete from public.webhooks where id = p_webhook_id;
  insert into public.audit_logs (org_id, project_id, actor_id, action, resource_type, resource_id, details)
  values (v_hook.org_id, v_hook.project_id, auth.uid(), 'webhook.deleted', 'webhook', p_webhook_id, '{}');
end $$;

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
  if not found or not public.is_org_member(v_project.org_id) then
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

  insert into public.audit_logs (org_id, project_id, actor_id, action, resource_type, resource_id, details)
  values (v_project.org_id, p_project_id, auth.uid(),
          case when p_dry_run then 'events.retention_dry_run' else 'events.retention_purge' end,
          'project', p_project_id,
          jsonb_build_object('count', v_deleted, 'cutoff', v_cutoff));

  return jsonb_build_object('dry_run', p_dry_run, 'affected', v_deleted,
                            'cutoff', v_cutoff);
end $$;
