# Cautio — Final Launch Readiness Audit

Date: 2026-12-14. Scope: integrated phase stack (PRs #8–#15) plus fix branches,
verified on branch `phase-11-production-verification` against the dev Supabase
project and a local production build (`next build` + `next start`).

Verification legend: **VERIFIED** = executed and observed · **CONFIGURATION
REQUIRED** = code ready, external setting missing · **BLOCKED** = could not be
verified in this environment · **NOT IMPLEMENTED** = does not exist ·
**NOT TESTED** = exists but not exercised here.

---

## 1. Product functionality — VERIFIED

Full developer journey executed end-to-end (`apps/web/scripts/phase11-journey.mjs`,
30/30 checks): register → email verify → sign in → org/project → API key →
local SDK install → signed ingest → dashboard visibility → detection rule →
synthetic trigger → worker → alert → notification prefs → webhook delivery →
key expiry/revocation → cross-tenant isolation. All passed against the dev
project with synthetic accounts only.

## 2. Authentication and account security — VERIFIED

- Email verification enforced: `create_project`/`create_api_key` reject
  unverified users (guard restored by migration `20261214180000` after a
  remote-only migration regression was found and repaired).
- `e2e-auth.mjs`: 56/56 — signup/verify/onboarding/login/forgot/reset, generic
  failure messages, open-redirect rejection, route protection, tenant 404s,
  double-submit safety, no-JS forms, axe clean, security headers.
- API keys: hashed at rest, scoped (`ingest`), optional expiry, revocable;
  expired and revoked keys return 401 (verified live).

## 3. Database and tenancy — VERIFIED

- 22 migrations, ordered, no duplicates; remote history matches local
  (`20261214170000` remote-only entry marked `reverted`, guard re-applied as
  `20261214180000`).
- RLS suite: 28/28 — org isolation, API-key RLS, cross-tenant reads denied.
- `database.types.ts` matches live schema (no drift).
- **Backup:** Supabase Free tier has **no automated backups / PITR** — only
  manual `supabase db dump` (requires Docker, unavailable here → rehearsal
  BLOCKED locally; documented procedure in repo). Protection today =
  migration replay; recommend Pro plan or scheduled dumps before real users.

## 4. API and SDK — VERIFIED

- `POST /v1/events`: auth, payload/severity validation, dedupe, rate limits —
  negative cases all return correct 4xx (journey + e2e-example).
- `GET /v1/health` → `{"status":"ok"}`.
- SDK (`@cautio/sdk`): packed tarball installed into a clean consumer project;
  TypeScript types verified; signing, retries (5xx yes / 4xx no), timeout
  (~400 ms abort verified), `CautioError` status/code surfacing — 7/7 unit
  tests. Minor: transport timeouts surface as raw `AbortError`, not
  `CautioError` (cosmetic).
- **CLI: NOT IMPLEMENTED** — no `bin` entry exists in any package; there is no
  CLI to test. Reported honestly rather than implied.

## 5. Detection and alert processing — VERIFIED (after real bug fix)

- **Bug found & fixed:** `prefetchRuleRows` bounded the window query with
  `toISOString()` (ms precision) while `timestamptz` stores µs — the newest
  event's own row was excluded, so threshold rules undercounted by one and
  never fired on the Nth ingested event. Fixed in `fix/worker-window-boundary`
  (+1 ms pad; in-memory window stats still exact). Reproduced via real ingest
  path before/after.
- Post-fix: journey alert generated; `beta-sim.mjs` 27/27 (org A alerts at
  threshold, org B below threshold gets none, stale-claim recovery works);
  `e2e-example.mjs` 5/5.

## 6. Email and webhook delivery — CONFIGURATION REQUIRED

- Webhook pipeline VERIFIED end-to-end: SSRF guard (public-IP DNS check,
  `redirect:"error"`, 10 s timeout), HMAC `X-Cautio-Signature`, atomic delivery
  claims, ≤5 attempts — journey confirmed `sent` + webhook.site receipt.
- Email channel: code complete but **SMTP not configured** — deliveries record
  honest `smtp_not_configured` failures. Set `CAUTIO_SMTP_URL` +
  `CAUTIO_EMAIL_FROM` (+ optional `CAUTIO_ALERT_EMAIL_TO` fallback) to enable.

## 7. Worker scheduling — CONFIGURATION REQUIRED

- Worker core verified locally (`process-events.ts`) and via
  `GET /api/internal/worker` (401 without secret, 200 with stats).
- Scheduler = GitHub Actions `event-worker.yml` (cron `*/5 * * * *`). Needs repo
  secrets `CAUTIO_WORKER_URL` and `CAUTIO_CRON_SECRET` (= Vercel `CRON_SECRET`).
  Not yet configured → events will not process on a schedule until set.

## 8. Backups and recovery — VERIFIED (Phase 15)

- Automated daily encrypted backups (`db-backup.yml`, 02:00 UTC): pg_dump via
  read-only `cautio_backup` role → **age X25519 authenticated encryption** →
  dedicated private repo `IconicImprints/cautio-backups` (independent of this
  repo; write-only deploy key). Retention 30d/12w/12m via
  `backup-retention.mjs`.
- Weekly restore drill runs **inside cautio-backups** (sole holder of the age
  identity) — restores newest `.dump.age` into disposable Postgres, verifies
  row counts. Phase-14 AES-CBC backups remain on `backup-store` branch,
  decryptable via legacy path until retired (see DISASTER-RECOVERY.md).
- App repo compromise yields ciphertext only — no decryption key material.
- Failure alerting: workflow failure + >26h freshness check → `backup`-labeled
  GitHub issue. Status: `store/backup-status.json` in cautio-backups.
- Runbooks: `docs/DISASTER-RECOVERY.md`, `docs/BACKUP-OPERATIONS.md`.
- Remaining: RPO ≈ 24h; no force-push protection on free private repo
  (git history mitigates); R2/B2 object-lock is the documented upgrade.

## 9. Dependencies and vulnerabilities — VERIFIED

- `npm audit`: **0 vulnerabilities** after `fix/sdk-vitest-tinypool` (vitest
  bump cleared the tinypool/mocker criticals; they were dev-only).
- Dependabot PRs #3–#7 still open; #7 proposes a TypeScript major — review
  before merging.

## 10. Production configuration — CONFIGURATION REQUIRED

| Variable | Purpose | Required | Verified present |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase endpoint | yes | yes (Vercel + local) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | anon key | yes | yes |
| `SUPABASE_SERVICE_ROLE_KEY` | worker/ingest internals | yes | local only — **missing on Vercel** |
| `CRON_SECRET` | worker endpoint auth | yes | local only — **missing on Vercel** |
| `CAUTIO_SMTP_URL` / `CAUTIO_EMAIL_FROM` | alert email | optional | no |
| `CAUTIO_ALERT_EMAIL_TO` | email fallback | optional | no |
| `CAUTIO_RETENTION_APPLY` | destructive purges | optional (off) | no |
| `DESIGN_PAGE_ENABLED` | /design showcase in prod | optional | no (intentional 404) |
| GH secrets `CAUTIO_WORKER_URL`, `CAUTIO_CRON_SECRET` | scheduler | yes for cron | not verified |

## 11. Regression summary — all executed on `phase-11-production-verification`

Phase 12 additions: PRs #16–#19 opened; `phase12-verify.mjs` 8/8 (worker 401
without/with wrong secret, 3 ingested threshold events → 1 alert, worker re-run
claims 0 and adds no alerts, revoked key → 401, cross-org events/projects
invisible); SDK tarball re-packed and re-installed into a clean consumer
(TypeScript check clean); `npm audit` still 0.

| Check | Result |
|---|---|
| lint / typecheck / `next build` | clean (4 pre-existing script warnings) |
| unit tests | 80/80 |
| RLS tests | 28/28 |
| e2e-auth | 56/56 |
| SDK tests | 7/7 |
| e2e-example | 5/5 |
| beta-sim | 27/27 |
| phase11-journey | 30/30 |
| phase12-verify (targeted) | 8/8 |
| hydration (`/`, `/signup`, `/login`, `/design`) | 0 console errors |
| `/v1/health`, worker 401/200 | correct |
| `supabase db lint` / backup rehearsal | BLOCKED — no Docker |
| `npm audit` | 0 vulnerabilities |

## 12. Remaining known risks

- `/login` dev-only PPR diagnostic (`cookies()` outside `<Suspense>`) — cosmetic,
  production unaffected; follow-up PR candidate.
- SDK timeout throws `AbortError` rather than `CautioError`.
- webhook.site 429s under repeated runs (external rate limit, not a defect).
- ~~Free-tier Supabase: no backups/PITR~~ — resolved in Phase 14: daily
  encrypted backups + weekly restore drill (see §8). RPO remains ~24h.
- GitHub Actions cron is best-effort (delays possible); worker is idempotent.

---

## Verdicts

**A. Private synthetic-data beta — YES, ready.** Every flow a beta developer
would touch is verified working end-to-end on the integrated branch, including
the detection→alert→webhook pipeline that had a real off-by-one bug (now fixed
and pushed as `fix/worker-window-boundary`). PRs are open: merge #8→#15, then
#16→#19 (order in `docs/PRIVATE-BETA-SETUP.md`), run `supabase db push`, set
the Vercel/GitHub secrets, and follow the beta setup checklist.

**B. Public developer launch — NOT YET.** Blocked on configuration, not code:
Vercel is missing `SUPABASE_SERVICE_ROLE_KEY`/`CRON_SECRET`, GitHub secrets for
the scheduler are unset, SMTP is unconfigured (email alerts silently degrade
to failed deliveries). Backups now exist (Phase 14); remaining gaps are SMTP
and SLA-grade scheduling.
All are setup tasks, but they are mandatory for a public launch.

**C. Production security monitoring for businesses — NO.** Not without backups,
SMTP deliverability, an SLA-grade scheduler (GitHub cron is best-effort), and
likely a paid Supabase tier. The code is sound; the operational posture is not
yet business-grade.
