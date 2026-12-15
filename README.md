# Cautio

Security monitoring and user moderation for developers. Cautio collects the auth
and security events your server sends, flags repeated failed logins, and lets
you ban users. Your app checks one endpoint to enforce it.

## Status

Early development. V1 scope and decisions are locked in [docs/PROJECT.md](docs/PROJECT.md).
The public landing page lives in `apps/web`, alongside real accounts on
Supabase: signup without email verification (currently disabled), login,
password reset, first-project onboarding, and tenancy tables protected
by Row Level Security. The full monitoring pipeline is implemented: API
keys (hashed secrets, scopes, expiry, revocation), security events with
deduplication, detection-rule evaluation (including per-entity
`group_by` thresholds), alert generation with dedupe, signed
webhook/email notifications, inline post-ingest processing plus a daily
Vercel Cron sweep, shared rate limiting, request signing on
`/v1/events`, per-project retention, synced users with ban/temp-ban/
unban moderation and a ban-status endpoint, and a project dashboard
(events, users, rules, alerts, keys, notifications, audit log).

## Layout

- `apps/web` — marketing site and dashboard (`@cautio/web`)
- `packages/sdk` — server-side SDK (`@cautio/sdk`, prerelease tarball on
  GitHub Releases; not yet on npm)

## License

MIT — see [LICENSE](LICENSE).
