-- Atomic delivery claiming: overlapping workers must not double-send.
-- 'sending' + claimed_at let a worker CAS-claim a delivery; stale claims
-- (>2min, e.g. crashed worker) become claimable again.
alter table public.notification_deliveries
  drop constraint notification_deliveries_status_check;
alter table public.notification_deliveries
  add constraint notification_deliveries_status_check
  check (status in ('pending', 'sending', 'sent', 'failed', 'skipped'));
alter table public.notification_deliveries
  add column claimed_at timestamptz;
create index notification_deliveries_claim_idx
  on public.notification_deliveries (status, claimed_at)
  where status in ('pending', 'failed', 'sending');
