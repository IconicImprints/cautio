# Backup & recovery

Cautio's data lives in a single Supabase Postgres project. This document
covers what exists today, what you must configure, and honest limitations.

## What Supabase provides

- **Free tier**: no automated backups and no point-in-time recovery (PITR).
  Data loss is possible — treat the free tier as acceptable for the private
  beta only.
- **Pro tier and above**: daily backups + optional PITR add-on. If the beta
  graduates, upgrade before onboarding real users.

## What we recommend (free, scriptable)

`apps/web/scripts/db-backup.mjs` wraps the Supabase CLI dump:

```sh
node apps/web/scripts/db-backup.mjs   # -> backups/cautio-YYYY-MM-DD.sql
```

Manual equivalent:

```sh
# Schema + data dump via Supabase CLI (linked project)
supabase db dump --linked -f backup-$(date +%F).sql
```

Or `pg_dump` against the pooled connection string (keep the password in
your password manager — never in the repo):

```sh
pg_dump "$SUPABASE_DB_URL" --no-owner --no-privileges -f cautio-$(date +%F).sql
```

Schedule it externally (cron/GitHub Actions with the DB password as a
secret) and store dumps outside Supabase.

## Restore procedure

1. Create a **new** Supabase project (do not restore in place).
2. `supabase link --project-ref <new-ref>` then apply migrations:
   `supabase db push` (all migrations are additive and replay cleanly).
3. Restore data: `psql "$NEW_DB_URL" -f backup-YYYY-MM-DD.sql` — or for a
   schema-only recovery, skip step 3 and let `db push` rebuild structure.
4. Point Vercel env vars (`NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) at
   the new project and redeploy.
5. Verify `/status`, sign in, and spot-check events/alerts.

## Migration rollback strategy

Migrations are **forward-only** — never edit an applied migration; ship
fixes as new ones (established convention). Rollback = deploy the previous
app build +, if schema must revert, write a new compensating migration.
`supabase db push` applies pending migrations in timestamp order; there is
no automatic down-migration.

## Data isolation during recovery

Restore into a fresh project keeps tenants isolated by construction (all
tenancy is row-level within one DB). Do not restore a production dump into
the dev project used for tests — it would mix synthetic and real data.

## Failure behaviour when DB is unavailable

- `/v1/events` returns `500 internal_error` (generic; no internals leak).
- Dashboard pages error via `error.tsx` boundaries; auth-gated routes
  redirect to login.
- The worker catches per-event and per-batch errors, records them in
  `worker_runs.error`, and exits non-zero so the scheduler surfaces it.
- `public_status()` degrades to safe defaults if tables are empty; if the
  DB is fully down the status page shows the API/ingest checks failing —
  honest, not fabricated.

## Paid-plan dependencies (explicit)

| Feature | Free tier | Needed for |
|---|---|---|
| Automated backups / PITR | No | Production data safety |
| Vercel Cron >1/day | No (daily only) | We already use GitHub Actions instead — no upgrade needed |
| Supabase compute sizing | Shared | Only if beta volume grows |
