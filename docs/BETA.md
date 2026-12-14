# Cautio Beta Guide

## What Cautio does today

Send security events → detection rules evaluate them → alerts land in
the dashboard, webhooks and (when SMTP is configured) email. See
[DEVELOPERS.md](DEVELOPERS.md) for the full API/SDK reference.

## Quickstart (5 minutes)

1. Sign up, verify email, create a project.
2. **API keys** → create an `ingest` key, copy the secret once.
3. `npm install @cautio/sdk` (or use the raw HTTP example in
   DEVELOPERS.md) and send one event.
4. **Detection rules** → create an `event_threshold` rule, e.g.
   `auth.login_failed` × 5 in 15 minutes.
5. Trigger it, watch **Alerts** populate, add a **webhook** on the
   Notifications page to receive signed `alert.created` deliveries.

A ready-made demo project exists in the dev environment ("Demo6" with a
threshold rule, API key and live webhook deliveries) — ask for access.

## Known limitations (beta)

- Two rule types only (`event_threshold`, `distinct_field_threshold`).
- Email requires platform SMTP configuration; until then deliveries are
  recorded as skipped.
- Webhook delivery retries are best-effort across worker runs.
- Rate limit: 60 events/min/key, 600/min/key-prefix.
- Retention purge runs on demand or via the scheduled worker when
  `CAUTIO_RETENTION_APPLY=true`.
- The public status page shows coarse counters, not per-tenant health.
- SDK packs cleanly for npm (`@cautio/sdk`); publication pending authorization.

## Feedback

Every project overview has a **Send feedback** form (bug, false positive,
integration difficulty, missing feature, other) — it lands in the
`beta_feedback` table visible to org members. You can also report issues
via GitHub Issues. Include: project id, event type, timestamps, and the
`worker_runs`/delivery status visible in the dashboard — never include
API secrets or webhook secrets.

## Example integration

`examples/auth-events/` is a runnable auth service that reports
login success/failure to Cautio with signed requests — see its README
for the full walkthrough (rule → alert in ~5 minutes).

## Troubleshooting

| Symptom | Check |
|---|---|
| 401 on ingest | Key revoked/expired? Signature headers stale (>5min)? |
| 429 | Per-key 60/min or per-prefix 600/min — see `Retry-After` |
| Event stays `pending` | Worker runs every ~5min; check `/status` last-run time |
| `dead` events | Failed 5 processing attempts — check `last_error` on the event |
| No webhook delivery | Endpoint reachable? Signature valid? Delivery log on Notifications page |
| No email | SMTP env configured? Per-user/project prefs enabled? |
