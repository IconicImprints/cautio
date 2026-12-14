# Cautio

Security monitoring and user moderation for developers. Cautio collects the auth
and security events your server sends, flags repeated failed logins, and lets
you ban users. Your app checks one endpoint to enforce it.

## Status

Early development. V1 scope and decisions are locked in [docs/PROJECT.md](docs/PROJECT.md).
The public landing page lives in `apps/web`, alongside real accounts on
Supabase: email-verified signup, login, password reset, first-project
onboarding, and tenancy tables protected by Row Level Security. The full
monitoring pipeline is implemented: API keys (hashed secrets, scopes,
expiry, revocation), security events with deduplication, detection-rule
evaluation, alert generation with dedupe, signed webhook/email
notifications, a scheduled processing worker (Vercel Cron), shared
rate limiting, request signing on `/v1/events`, per-project retention,
and a project dashboard (events, rules, alerts, keys, notifications).

## Layout

- `apps/web` — marketing site and dashboard (`@cautio/web`)
- `packages/sdk` — server-side SDK (`@cautio/sdk`, not yet published)

## License

MIT — see [LICENSE](LICENSE).
