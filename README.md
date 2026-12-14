# Cautio

Security monitoring and user moderation for developers. Cautio collects the auth
and security events your server sends, flags repeated failed logins, and lets
you ban users. Your app checks one endpoint to enforce it.

## Status

Early development. V1 scope and decisions are locked in [docs/PROJECT.md](docs/PROJECT.md).
The public landing page lives in `apps/web`, alongside real accounts on
Supabase: email-verified signup, login, password reset, first-project
onboarding, and tenancy tables protected by Row Level Security. The core
database schema is in place — API keys (hashed secrets, scopes, expiry,
revocation), security events with deduplication, detection rules and
alerts — plus a `POST /v1/events` ingestion endpoint.

## Layout

- `apps/web` — marketing site and (later) the dashboard (`@cautio/web`)
- `packages/sdk` — server-side SDK (`@cautio/sdk`, not yet published)

## License

MIT — see [LICENSE](LICENSE).
