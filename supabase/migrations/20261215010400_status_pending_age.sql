-- Expose the age of the oldest pending/processing event so /status can
-- flag degraded processing when the queue backs up.
create or replace function public.public_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last_worker record;
  v_pending int;
  v_oldest_pending timestamptz;
  v_failed_24h int;
  v_notify_failed_24h int;
begin
  select * into v_last_worker from public.worker_runs
  order by started_at desc limit 1;

  select count(*), min(case when status = 'processing'
                            then coalesce(claimed_at, received_at)
                            else received_at end)
    into v_pending, v_oldest_pending
  from public.security_events
  where status in ('pending','processing');

  select coalesce(sum(failed),0) into v_failed_24h from public.worker_runs
  where started_at > now() - interval '24 hours';

  select coalesce(sum(notifications_failed),0) into v_notify_failed_24h
  from public.worker_runs where started_at > now() - interval '24 hours';

  return jsonb_build_object(
    'api', 'operational',
    'ingest_pending', v_pending,
    'oldest_pending_at', v_oldest_pending,
    'oldest_pending_age_seconds', case
      when v_oldest_pending is null then null
      else greatest(0, extract(epoch from (now() - v_oldest_pending)))::int
    end,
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
