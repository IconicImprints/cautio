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
