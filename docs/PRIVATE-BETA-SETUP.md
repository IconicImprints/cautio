# Cautio — Private Beta Setup

Everything needed to take the integrated branch (`phase-11-production-verification`,
PR #19) to a working private beta. No secret values appear in this document —
fill them in from your own dashboards.

## 1. Merge order (GitHub)

Merge PRs in this exact order, retargeting each next PR to `main` after the
previous merge (merge commits, not squash — see `docs/MERGE-PLAN.md`):

1. #8 `phase-3-auth`
2. #9 `phase-4-core-schema`
3. #10 `phase-5-dashboard`
4. #11 `phase-5b-detection-engine`
5. #12 `phase-6-production-readiness`
6. #13 `phase-7-beta-readiness`
7. #14 `phase-8-beta-launch`
8. #15 `phase-9-private-beta-readiness`
9. #16 `fix/html-hydration-warning`
10. #17 `fix/restore-email-verification-guard`
11. #18 `fix/e2e-auth-status-card`
12. #19 `phase-11-production-verification` (contains the SDK vitest fix and the
    worker window-boundary fix — no separate PRs exist for those branches
    because they are already contained in #19)

After all merges: `supabase db push` against the target project, then
regenerate `database.types.ts` if the schema drifted.

## 2. Vercel environment variables

Project → Settings → Environment Variables (Production + Preview):

| Name | Required | Value source |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | same page → "anon public" key |
| `SUPABASE_SERVICE_ROLE_KEY` | yes (worker) | same page → "service_role" secret — **never commit or log it** |
| `CRON_SECRET` | yes (worker) | generate a long random string; reuse as `CAUTIO_CRON_SECRET` below |
| `CAUTIO_SMTP_URL` | for email alerts | SMTP connection URL (e.g. your provider's smtps endpoint) |
| `CAUTIO_EMAIL_FROM` | with SMTP | verified sender address |
| `CAUTIO_ALERT_EMAIL_TO` | optional | ops fallback mailbox |
| `CAUTIO_RETENTION_APPLY` | optional | leave unset/`false` (destructive purges are opt-in) |
| `DESIGN_PAGE_ENABLED` | optional | leave unset (`/design` 404s in prod by design) |

Already present on the project: the two `NEXT_PUBLIC_*` variables. The rest
must be added before the worker can run.

## 3. GitHub Actions secrets

Repo → Settings → Secrets and variables → Actions:

| Name | Value |
|---|---|
| `CAUTIO_WORKER_URL` | your deployment origin, e.g. `https://<app>.vercel.app` (no trailing slash) |
| `CAUTIO_CRON_SECRET` | **same value** as Vercel `CRON_SECRET` |

The `event-worker` workflow calls `GET /api/internal/worker` every 5 minutes.
It skips silently until both secrets exist.

## 4. Supabase setup

1. Create/select the project; run `supabase link --project-ref <ref>` locally.
2. `supabase db push` — applies all 22 migrations in order (additive only).
3. Confirm auth settings: email confirmations ON (do not disable — the
   `create_project` guard depends on `email_confirmed_at`).
4. For backups on Free tier: schedule `supabase db dump` externally (needs
   Docker) — there is no automated backup or PITR on Free.

## 5. Worker configuration

- Endpoint: `GET /api/internal/worker` with `Authorization: Bearer $CRON_SECRET`.
- Manual run (works today, no deploy needed):
  `node apps/web/scripts/process-events.ts` (fetches the service key at
  runtime; requires `supabase` CLI login).
- Concurrency-safe (SKIP LOCKED); overlapping cron/manual runs are harmless.

## 6. SMTP configuration

Without `CAUTIO_SMTP_URL` + `CAUTIO_EMAIL_FROM`, email deliveries are recorded
as `smtp_not_configured` failures — webhook deliveries are unaffected.
Per-user email prefs and org-member resolution already work; set
`CAUTIO_ALERT_EMAIL_TO` as an ops fallback.

## 7. Safe test-account creation

- Use `*@example.invalid` or a mailbox you control; confirm the email via the
  app's verify flow (required before project creation).
- Never use real customer data. The journey script
  (`apps/web/scripts/phase11-journey.mjs`) creates and deletes its own
  synthetic users — it is safe to re-run.

## 8. First-project setup

Dashboard → New project → name + environment → create. Then API keys →
create key with `ingest` scope; the secret is shown **once**.

## 9. First-event verification

Send a signed event (SDK quickstart or `POST /v1/events` with the key):

```json
{ "type": "auth.login_failed", "severity": "warning",
  "payload": { "user": "test", "reason": "bad_password" } }
```

Expect `202 {"event_id": ..., "deduplicated": false}`. The event appears on
the project dashboard within seconds (status `pending` → `processed` after
the next worker run).

## 10. First-alert verification

1. Create a detection rule: type `event_threshold`,
   `event_type: "auth.login_failed"`, `threshold: 3`, `window_minutes: 15`.
2. Send 3 failed-login events.
3. Trigger the worker (wait ≤5 min for cron, or run it manually).
4. Expect exactly one alert "brute force: threshold reached"; a webhook
   delivery row reaches `sent` if a webhook is configured.
5. Re-running the worker must not duplicate alerts (verified: second run
   claims 0 events, alert count unchanged).
