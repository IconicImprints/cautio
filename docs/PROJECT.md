# Cautio Project Decisions (locked)

## Product

Cautio is a security monitoring and user moderation platform for developers
(indie hackers, small startups, people building with AI coding tools).

### Real V1 workflow

1. A developer creates a project; Cautio generates a SECRET server-side API key
   (shown once; stored hashed; rotate/revoke supported).
2. They connect their app via the SDK or REST API (server-side only).
3. Their server sends authentication and security events:
   `auth.login_success`, `auth.login_failed`, `auth.signup`,
   `security.suspicious`, `security.rate_limited`.
4. Cautio shows events, synced users, and activity.
5. Cautio detects repeated failed logins (configurable threshold and window)
   and raises an alert.
6. The developer can ban, temporarily ban, or unban users from the dashboard,
   with a reason.
7. Their app calls Cautio's user-status endpoint and enforces the ban itself.
   **Cautio cannot block users on its own.**
8. Every sensitive action is recorded in an audit log.

### Explicit non-goals for V1

- Does not monitor an app automatically without integration code.
- Does not read Supabase logs or hold a Supabase service key.
- Does not enforce bans itself (the app must check the status endpoint).
- No browser-side/public keys.
- No AI risk scoring.
- No team accounts yet.

### Pricing

$0. No billing, no tiers.

## Stack

- Monorepo: npm workspaces (`apps/*`, `packages/*`).
- Web: Next.js (App Router) + TypeScript + Tailwind CSS, `src/` directory,
  import alias `@/*`. Workspace name `@cautio/web`.
- SDK: `@cautio/sdk` (server-side only).
- Fonts: Geist Sans / Geist Mono via the `geist` npm package (no external
  font requests).
- Deploy target: Vercel (preview deployments only until launch).

## Licensing

MIT.

## Environment

- `SITE_URL` — canonical site URL (safe default in code).
- `SITE_INDEXABLE` — `"true"` enables search indexing; default `"false"`
  (site is noindex until launch).
- `DESIGN_PAGE_ENABLED` — `"true"` exposes `/design` (component showcase);
  it 404s in production builds otherwise. Always noindex.

## Architecture decisions (locked)

- API routes live at `/v1/*` directly (`src/app/v1/...`), NOT under `/api`.
  Matches the landing snippets (`POST /v1/events`).
- No third-party UI library. Hand-built components on Tailwind v4 tokens,
  native elements, and native `<dialog>`, in `apps/web/src/components/ui/`.
- Allowed small deps: clsx, server-only, zod, vitest,
  @testing-library/react, @testing-library/user-event, jsdom,
  @vitejs/plugin-react. Anything else requires approval first.
- Dark theme only in V1; tokens stay semantic.
- `/design` is gated twice: `src/proxy.ts` returns a real 404 before render
  (workaround for the Next.js cacheComponents bug where `notFound()` returns
  HTTP 200), and the page re-checks the flag per request. Always noindex.
- Env vars are validated lazily via `src/lib/env.ts` (zod + `server-only`);
  errors list variable NAMES only, never values. No `env.public.ts` exists —
  no `NEXT_PUBLIC_*` value is used yet.
- Standard API error shape: `{ "error": { "code", "message" } }` via
  `src/lib/api/errors.ts` (`apiError`, `methodNotAllowed`).
- `/v1/health` returns `{"status":"ok"}` with `Cache-Control: no-store`;
  other methods return 405 + `Allow` header.
- Exactly one implementation each of Tabs (`ui/Tabs.tsx`) and CopyButton
  (`ui/CopyButton.tsx`); the landing page uses them via `CommandTabs`.

## Repo workflow

- `main` is the integration branch. Work happens on `phase-N-*` branches.
- Conventional Commits. Small, reviewable commits.
- PRs are squash-merged only with explicit approval. Never force-push `main`.
- CI (`.github/workflows/ci.yml`): lint, typecheck, build, test on PRs and
  pushes to `main`.

## Phase log

- Phase 1 (foundation): env validation, `/v1/health`, API error shape,
  in-app UI kit (`src/components/ui/`), gated `/design` showcase, global
  error/not-found pages, Prettier/EditorConfig, Vitest + RTL, CI workflow,
  dependabot, PR template, `.nvmrc` (Node 24). `tsconfig` has `strict` +
  `noUncheckedIndexedAccess`.

## Phase 3 decisions (auth, onboarding, tenancy)

- Supabase project `cautio`, ref `hprfmtcrnglqwluhkebf`, region `ap-south-1`,
  org NexusLabs. Linked via `supabase link`; migrations in
  `supabase/migrations/` are never edited after being applied.
- Auth config lives in `supabase/config.toml` and is pushed with
  `supabase config push`: site_url `https://cautio-web.vercel.app`,
  redirect allowlist (localhost + production + team `*.vercel.app`
  previews), email confirmations TEMPORARILY DISABLED (see below),
  double_confirm_changes,
  secure_password_change, anonymous sign-ins off, no OAuth, min password
  length 10 with letters+digits, email max_frequency 60s, OTP 3600s,
  refresh rotation on, JWT 3600s.
- Email confirmations are DISABLED as of 2026-12-15: Supabase's default
  SMTP is rate-limited (~2 emails/hour), which blocked real signups.
  `auth.email.enable_confirmations = false` in config.toml; signup now
  returns a session immediately and lands on /onboarding. TRADEOFF:
  with confirmations off, Supabase reveals existing emails — the signup
  action maps every auth failure to one neutral message ("We couldn't
  create that account. If you already have one, log in."). RE-ENABLE:
  set `enable_confirmations = true` in supabase/config.toml, run
  `supabase config push`, and restore the `data.session ? /onboarding :
  /verify-email` branch already kept in `app/signup/actions.ts`; the
  /verify-email page, pending-email cookie and /auth/confirm flow are
  dormant but intact. Password reset is unaffected.
- Custom confirmation/recovery email templates exist in
  `supabase/templates/` but are NOT yet declared in config.toml: the free
  tier rejects template pushes with the default email provider. They are
  wired up once custom SMTP is configured (required before launch, Phase
  10). Until then Supabase default emails are used.
- The app uses ONLY the publishable key (`NEXT_PUBLIC_SUPABASE_*`). No
  service-role/secret key exists in the repo, Vercel env, or app code.
  Static tests fail on `service_role`, `sb_secret`, `SUPABASE_SERVICE`
  under `src/` and on any `getSession(` call (authorization uses
  `auth.getUser()` only). No browser-side Supabase client — all auth goes
  through server actions and `src/proxy.ts`.
- Tenancy: `organizations`, `org_members`, `projects`, `audit_logs` in
  `public`, all with ENABLE + FORCE RLS. Clients get SELECT only;
  all writes go through security-definer RPCs (`is_org_member`,
  `create_project`). Default privileges in `public` are altered so future
  tables/functions do NOT inherit broad anon/authenticated grants — every
  new table must get explicit grants + RLS.
- `create_project` never accepts an org id (cannot target another
  tenant), serializes per-user via advisory lock, requires
  `email_confirmed_at`, caps at 5 projects/org, enforces case-insensitive
  unique project names, and writes `workspace.created`/`project.created`
  audit rows.
- Email links carry `token_hash` + `type` to `/auth/confirm`; the GET only
  renders a Confirm button (email scanners prefetch links) and the POST
  server action runs `verifyOtp`. `Referrer-Policy: no-referrer` on
  `/auth/*`.
- `src/lib/auth/safe-redirect.ts` allowlists `next` targets to
  `/app`, `/onboarding`, `/reset-password` same-origin paths.
- `src/proxy.ts` (Next 16 proxy, renamed middleware) refreshes the
  Supabase session and gates `/app/**`, `/onboarding`, auth pages;
  auth/app responses get `Cache-Control: private, no-store` +
  `X-Robots-Tag: noindex`. `/design` gate preserved.
- Auth/onboarding/app pages use `export const instant = false` (they read
  cookies/searchParams at request time under Cache Components).
- Vercel function region `bom1` via `apps/web/vercel.json`.
- RLS/DB suite: `npm run test:rls` (vitest.rls.config.ts) — Docker
  unavailable, so it targets the linked dev project. The service key is
  fetched at runtime into memory only; test users are `rlstest+…@` and
  deleted in `afterAll`. Catalog checks run via `supabase db query
  --linked`.
- E2E: `node scripts/e2e-auth.mjs` and `node scripts/e2e-users.mjs`
  against `next start` + system Chrome (`channel: "chrome"`; bundled
  Chromium is blocked by Device Guard). Covers signup/verify/onboard,
  neutral enumeration surfaces, reset + scope:'others' sign-out, open
  redirects, route protection, tenant 404 parity, double-submit, no-JS
  forms, axe, headers, screenshots; users E2E covers the ban flow.
  Against Vercel preview deployments set `VERCEL_BYPASS` in `.env.local`
  (or the environment) to a `protectionBypass` token for `cautio-web`
  created via the Vercel API (`forAutomation`); the script sends it as
  the `x-vercel-protection-bypass` header. The value is read from the
  environment only — never commit or print it.

## Risks / launch blockers (carried forward)

- Supabase built-in SMTP rate limits are tight; custom SMTP is REQUIRED
  before public launch (Phase 10) — also unlocks the custom email
  templates in `supabase/templates/`.
- Free-tier Supabase projects pause after inactivity.
- No captcha in V1 (postponed).
- Vercel Authentication on preview URLs may interfere with emailed links
  on preview deployments; production alias is unaffected.

## Phase 4 decisions (API keys, security events, detection, alerts)

- New tables (same conventions: ENABLE+FORCE RLS, SELECT-only to
  authenticated, writes via security-definer RPCs): `api_keys`,
  `security_events`, `detection_rules`, `alerts`.
- API keys: `cau_` + 43 base64url chars (256-bit `gen_random_bytes`),
  generated inside `public.create_api_key`. Only a bcrypt hash
  (`extensions.crypt`, cost 10) is stored; the 12-char prefix is the
  public lookup handle and is unique. Scopes are an allowlist
  (`ingest`, `read`) enforced by `api_key_scopes_valid`. Secrets are
  returned exactly once in the RPC response and never logged or stored
  elsewhere. `last_used_at` writes are throttled to 1/minute.
- `public.validate_api_key(prefix, secret)` and
  `public.ingest_event(...)` are executable by `anon` — machine callers
  authenticate with the publishable key + API key, no user JWT. Any
  failure (unknown prefix, wrong secret, revoked, expired) returns the
  same empty result; there is no oracle.
- `ingest_event` re-validates the key internally so org/project/key
  attribution cannot be forged by the caller. `dedupe_key` uniqueness is
  per-project via a partial unique index; duplicates return null rather
  than erroring. Payloads are size-capped (64KB payload / 16KB source).
- `security_events.status` (`pending`/`processed`/`failed`) is the hook
  for the Phase 5+ processing pipeline; `detection_rules` and `alerts`
  are schema-only infrastructure — no write RPCs yet.
- Server API lives in `src/lib/api/`: `keys.ts` (create/list/revoke via
  authenticated RPCs), `events.ts` (`ingestEvent` via the anon client,
  `listProjectEvents` via RLS), `key-format.ts`, `events-schema.ts`,
  `rate-limit.ts` (in-memory fixed window — per-instance only, shared
  store is a later phase). `src/lib/supabase/anon.ts` is a cookie-less
  publishable-key client for `/v1` machine endpoints.
- `POST /v1/events` accepts `Authorization: Bearer cau_…` or
  `X-API-Key`, rate-limits 60 req/min per key prefix, zod-validates the
  body, and returns 202 `{event_id, deduplicated}` — 401 for invalid
  keys, 429 with `Retry-After`. It is functional but NOT
  production-hardened (no request signing, per-instance rate limit).
- There is no API-key management UI yet — that is Phase 5 dashboard
  work. Keys are created via the RPC (tests exercise it directly).

## Phase 5B decisions (detection engine, alerts, SDK)

- Event processing: `claim_security_events` (SKIP LOCKED, service_role
  only, stale-claim reclaim >5min, attempts++) + `complete_event_processing`
  (processed/failed, dead at 5 attempts). Worker core in
  `src/lib/worker/run.ts`; CLI wrapper `scripts/process-events.ts`.
- Detection rules are data, not code: `event_threshold` and
  `distinct_field_threshold` types with zod-clamped config — nothing
  user-supplied is executed.
- Alert dedupe: unique index `alerts_event_rule_idx` on
  (event_id, rule_id); inserts conflict-tolerant.
- Shared rate limiting: `rate_limit_buckets` + `rate_limit_hit` RPC
  (atomic upsert, fixed window) — replaces in-memory limiter on
  `/v1/events` (60/min per key prefix).
- `@cautio/sdk` (packages/sdk): ESM, `Cautio` client with validation,
  timeout, retry only on transport/5xx, `dedupeKey` support.

## Phase 6 decisions (production readiness)

- Scheduling: events are processed inline after ingest via `after()`
  (project-scoped, ≤50 events, 8s budget, best-effort). Vercel Cron →
  `GET /api/internal/worker` daily at 03:00 UTC (Hobby plan allows one
  cron/day) as the sweep backstop; GitHub Actions `event-worker` remains
  for manual `workflow_dispatch` only — its `schedule:` trigger was
  removed after GitHub never fired it (zero schedule-event runs repo-wide
  as of 2026-12-15). Auth: `Authorization: Bearer $CRON_SECRET`
  (timing-safe compare); Vercel injects it automatically. Route needs
  `SUPABASE_SERVICE_ROLE_KEY` + `NEXT_PUBLIC_SUPABASE_URL` env vars —
  server-only, allowlisted in security-scans.test.ts.
- Worker runs are logged to `worker_runs` (claimed/processed/failed/
  alerts/notifications counts + error) for ops visibility.
- Notifications: `webhooks` (per-project, `alert.created` events,
  HMAC-SHA256 signed deliveries via X-Cautio-Signature/Timestamp/Event
  headers, secret shown once + column-level grant excludes it from
  SELECT), `notification_deliveries` (pending/sent/failed/skipped,
  attempts ≤5, response codes), `notification_preferences`
  (email_enabled, min_severity info|warning|critical).
- SSRF: two layers — `webhook_input_valid` SQL + `isAllowedWebhookUrl`
  TS check reject localhost/private IP literals/internal TLDs/credentials
  at write time; delivery re-checks DNS resolution and every resolved IP
  must be public. `redirect: "error"` prevents redirect-based bypass.
- Email: DISABLED until SMTP exists (migration 20261215020000). The
  worker only enqueues `channel='email'` deliveries when
  `CAUTIO_SMTP_URL` + `CAUTIO_EMAIL_FROM` are set; otherwise leftover
  email deliveries finalize as `skipped` and alerts go by webhook only.
  The notifications UI hides email preferences when SMTP is absent.
  Minimal SMTP client (`src/lib/notifications/smtp.ts`) +
  `CAUTIO_ALERT_EMAIL_TO` fallback are ready for when SMTP is
  configured; nothing is faked.
- Request signing: optional `X-Cautio-Timestamp` + `X-Cautio-Signature`
  on `/v1/events`; HMAC-SHA256 over `POST\n/v1/events\n<ts>\n<sha256(body)>`
  keyed by the API secret, ±300s window, timing-safe compare. Unsigned
  requests still accepted (migration path documented); SDK signs by
  default (`signRequests: true`).
- Retention: `projects.retention_days` (7–3650, default 90) +
  `set_project_retention` RPC + `purge_project_events` RPC (batched ≤5000,
  skips events referenced by open/acknowledged alerts, dry-run default,
  service-role bypass for scheduled purges without audit flooding).
  `scripts/retention.ts` is dry-run unless `--apply`.
