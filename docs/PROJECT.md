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
