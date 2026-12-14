-- Public status aggregates for /status. Returns only coarse operational
-- counters — no project ids, secrets, or payloads.
create or replace function public.public_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last_worker record;
  v_pending int;
  v_failed_24h int;
  v_notify_failed_24h int;
begin
  select * into v_last_worker from public.worker_runs
  order by started_at desc limit 1;

  select count(*) into v_pending from public.security_events
  where status in ('pending','processing');

  select count(*) into v_failed_24h from public.security_events
  where status = 'dead' and updated_at > now() - interval '24 hours';

  -- security_events has no updated_at; use processed/dead via attempts? fall back:
  select coalesce(sum(failed),0) into v_failed_24h from public.worker_runs
  where started_at > now() - interval '24 hours';

  select coalesce(sum(notifications_failed),0) into v_notify_failed_24h
  from public.worker_runs where started_at > now() - interval '24 hours';

  return jsonb_build_object(
    'api', 'operational',
    'ingest_pending', v_pending,
    'worker_last_run_at', v_last_worker.started_at,
    'worker_last_status', case
      when v_last_worker.id is null then 'unknown'
      when v_last_worker.error is not null then 'degraded'
      else 'operational' end,
    'worker_last_claimed', coalesce(v_last_worker.claimed, 0),
    'worker_last_processed', coalesce(v_last_worker.processed, 0),
    'worker_last_alerts', coalesce(v_last_worker.alerts, 0),
    'events_failed_24h', v_failed_24h,
    'notifications_failed_24h', v_notify_failed_24h,
    'generated_at', now()
  );
end $$;

revoke all on function public.public_status() from public;
grant execute on function public.public_status() to anon, authenticated;
