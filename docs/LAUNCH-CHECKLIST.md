# Launch checklist — external beta

Configuration reference for taking Cautio from merged PRs to a running beta.
**Never commit secrets.** Values live in Vercel env vars, GitHub repo secrets,
and your password manager.

## 1. Supabase (production project)

- [ ] Create/confirm production project; note project ref.
- [ ] `supabase link --project-ref <prod-ref>` then `supabase db push` —
      applies all migrations in order. Verify `supabase db lint --linked` clean.
- [ ] Auth settings: enable email confirmations; set Site URL + redirect URLs
      to the production domain (`/auth/callback`, `/reset-password`).
- [ ] SMTP for Supabase auth emails (separate from alert SMTP below).
- [ ] Rotate the DB password out of `.secrets/` into a password manager,
      then delete `.secrets/`.

## 2. Vercel

Env vars (Production + Preview as appropriate):

| Var | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key (public-safe; the env name is PUBLISHABLE, not ANON) |
| `SUPABASE_SERVICE_ROLE_KEY` | worker/notifications only — **never** expose to client |
| `CRON_SECRET` | bearer token for `/api/internal/worker` |
| `CAUTIO_WORKER_URL` | absolute URL of the deployment (used by GitHub Action) |
| `CAUTIO_SMTP_URL` | `smtp://`/`smtps://` URL for alert emails (optional; deliveries skip honestly if unset) |
| `CAUTIO_EMAIL_FROM` | From address for alert emails |
| `CAUTIO_ALERT_EMAIL_TO` | ops fallback recipient |
| `CAUTIO_RETENTION_APPLY` | `true` to enable destructive retention purges (default off — dry-run only) |

- [ ] Deploy `main`; confirm `/`, `/status`, `/login` render.
- [ ] Confirm `/api/internal/worker` → 401 without auth, 200 with bearer.

## 3. GitHub Actions

Repo secrets (Settings → Secrets → Actions):

| Secret | Value |
|---|---|
| `CAUTIO_WORKER_URL` | e.g. `https://cautio.vercel.app` |
| `CAUTIO_CRON_SECRET` | same value as Vercel `CRON_SECRET` |

- [ ] `.github/workflows/event-worker.yml` runs every 5 min; verify first
      scheduled run in the Actions tab and a `worker_runs` row appears.

## 4. SMTP (alert emails)

- [ ] Provision SMTP (e.g. Resend/Postmark/SES SMTP endpoint).
- [ ] Set `CAUTIO_SMTP_URL`, `CAUTIO_EMAIL_FROM`, `CAUTIO_ALERT_EMAIL_TO`.
- [ ] Trigger a test alert; confirm `notification_deliveries` shows `sent`
      (not `skipped`).

## 5. SDK distribution

- [ ] `cd packages/sdk && npm publish` (requires npm auth; name
      `@cautio/sdk` verified available). Or document source-install for beta.
- [ ] Verify `npm view @cautio/sdk` and a clean `npm install` in a scratch dir.

## 6. Beta invite

- [ ] Send beta users: app URL, `docs/BETA.md` (via repo or PDF), `/status`.
- [ ] Confirm feedback form works (project overview → "Send feedback").
- [ ] Decide `CAUTIO_RETENTION_APPLY` only after reviewing a dry-run report.
