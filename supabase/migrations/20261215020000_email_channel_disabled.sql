-- Email channel is disabled until SMTP is configured (CAUTIO_SMTP_URL /
-- CAUTIO_EMAIL_FROM on Vercel). The worker no longer enqueues email
-- deliveries and finalizes leftover ones as 'skipped'. Mark the existing
-- backlog the same way so /status and delivery lists stop showing
-- smtp_not_configured noise. 'skipped' is already a valid status.
update public.notification_deliveries
set status = 'skipped',
    claimed_at = null,
    last_error = 'smtp_not_configured'
where channel = 'email'
  and status in ('pending', 'failed', 'sending');
