# Cautio Developer Documentation

Cautio is a security-event monitoring service: you send events to
`POST /v1/events`, detection rules evaluate them, and alerts are delivered
to your dashboard, webhooks and email.

## Getting started

1. Sign up at the app, create a project (onboarding creates one
   automatically; email verification is currently off).
2. Open the project → **API keys** → create a key (the `ingest` scope —
   "Send events and check ban status"). Copy the `cau_…` secret
   immediately — it is shown once and only its bcrypt hash is stored.
3. Install the SDK or call the API directly. The SDK is not on npm yet —
   install the prerelease tarball:

   ```bash
   npm install https://github.com/IconicImprints/cautio/releases/download/sdk-v0.1.0/cautio-sdk-0.1.0.tgz
   ```

## Sending your first event

```ts
import { Cautio } from "@cautio/sdk";

const cautio = new Cautio({ apiKey: process.env.CAUTIO_API_KEY! });

await cautio.events.ingest({
  type: "auth.login_failed",
  severity: "warning",
  source: { provider: "my-app" },
  payload: { reason: "invalid_credentials", ip: "203.0.113.7" },
  dedupeKey: "attempt-123", // optional idempotency key
});
```

Or raw HTTP:

```bash
curl -X POST https://<app>/v1/events \
  -H "Authorization: Bearer cau_…" \
  -H "Content-Type: application/json" \
  -d '{"type":"auth.login_failed","severity":"warning","payload":{},"source":{}}'
```

Response: `202 {"event_id":"…","deduplicated":false}`. A repeated
`dedupe_key` returns `event_id: null, deduplicated: true`.

Event fields: `type` (1–120 chars), `severity` (`info|warning|critical`),
`payload`/`source` (JSON, ≤64KB/≤16KB), `occurred_at` (ISO 8601, clamped
to [now−400d, now+1h]), `dedupe_key` (≤200 chars, per-project unique).
When `payload` contains `user_id` (or `userId`, or `user.id`) and/or an
email field, the user is upserted into **Users** automatically.

## Users, bans & enforcement

Cautio stores ban state; **your app enforces it**. Cautio cannot block
anyone itself — your server asks and your own code denies the request.

Every screen and doc says this plainly: a ban in Cautio is a record, not
a block.

Users appear under **Users** (synced from event payloads, or explicitly
via `POST /v1/users/sync`). From a user's profile you can **ban**,
**temp-ban** (1h–30d or custom ≤365d) or **unban**, with a required
reason; every action lands in the project's **Audit log**.

### Status endpoint

```
GET /v1/users/{external_id}/status
→ {"external_id","status":"active"|"banned","banned_until","reason","known"}
```

Unknown users return `status: "active", known: false`. Temporary bans
expire at read time (`banned_until` vs now — no cron). Responses are
`Cache-Control: no-store`. The same `ingest` scope covers this endpoint.

```
POST /v1/users/sync   {"external_id":"u_123","email":"u@x.test"?}
→ same status object
```

### SDK

```ts
const cautio = new Cautio({ apiKey: process.env.CAUTIO_API_KEY! });

const status = await cautio.users.getStatus("u_123");
await cautio.users.sync({ externalId: "u_123", email: "u@x.test" });
const banned = await cautio.isBanned("u_123"); // boolean
```

Status checks use a short timeout (`statusTimeoutMs`, default **2s**)
and **fail open** by default. Fail-open means: if Cautio is unreachable,
rate limited, or slower than the timeout, `isBanned` returns `false` —
the user is let through. That keeps your app available during a Cautio
outage, but a banned user can slip through while Cautio is down. Set
`failClosed: true` to treat those same failures as banned instead —
safer against abuse, but your app then blocks everyone during a Cautio
outage. Pick `failClosed` if blocking bad users matters more than
availability; the error is always reported via `onError` either way.
`users.sync` always throws on failure (it is an explicit call, not the
enforcement path).

### Supabase login-handler example

Check the ban after a successful sign-in, before issuing a session:

```ts
import { createClient } from "@supabase/supabase-js";
import { Cautio } from "@cautio/sdk";

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_ANON_KEY!);
const cautio = new Cautio({ apiKey: process.env.CAUTIO_API_KEY! }); // cau_…

export async function onLogin(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { ok: false, error };

  if (await cautio.isBanned(data.user.id)) {
    await supabase.auth.signOut();
    return { ok: false, error: "Account suspended" };
  }
  return { ok: true, session: data.session };
}
```

`isBanned` fails open by default — if Cautio is unreachable, rate
limited or slow it returns `false`. Use `failClosed: true` if you would
rather block logins during a Cautio outage; pair either mode with
`onError` logging so you can see enforcement-check failures.

## Detection rules

Rules live under **Detection rules**. Supported types:

| Type | Config | Fires when |
|---|---|---|
| `event_threshold` | `event_type?`, `window_minutes` (1–1440), `threshold` (2–1000), `severity?`, `group_by?` | ≥N events of that type in the window — or ≥N events sharing one `group_by` value (e.g. `payload.ip`) when set |
| `distinct_field_threshold` | `field` (required `source.`/`payload.` path) + the same window/threshold/severity keys | ≥N distinct values of `field` in the window |

The dashboard's guided form writes these configs for you — no JSON
editing needed. `group_by` counts per entity (same user / same IP);
without it the count is project-wide.

Config is validated structured JSON — rules never execute user code.
Each matching event produces at most one alert per rule
(`alerts(event_id, rule_id)` is unique).

## Alerts & notifications

Alerts appear under **Alerts** with severity, related event and rule.
Lifecycle: open → acknowledged → resolved (or reopened).

**Webhooks** (**Notifications** page): Cautio POSTs
`{"type":"alert.created","data":{…}}` with headers
`X-Cautio-Timestamp`, `X-Cautio-Signature`, `X-Cautio-Event`.
Verify the signature (SDK helper below). Endpoints must be public
http(s) — private/internal targets are rejected at write time and again
at delivery (DNS + IP checks, no redirects).

**Email**: project-level toggle + minimum severity, plus per-user
preferences. Requires SMTP env configuration (see `.env.example`);
until configured, email deliveries are recorded as skipped — they are
never faked.

## Request signing (recommended)

`/v1/events` accepts optional `X-Cautio-Timestamp` +
`X-Cautio-Signature`. Signature = hex HMAC-SHA256 of

```
POST\n/v1/events\n<unixSeconds>\n<sha256hex(rawBody)>
```

keyed by your API secret, valid ±300s (replay protection). Unsigned
requests are still accepted during migration; the SDK signs by default
(`signRequests: true`). To require signing later, reject requests
missing the headers at the edge.

## Rate limits

- `POST /v1/events`: 60 req/min per API key + 600 req/min per key
  prefix (shared, persistent, atomic fixed window).
- `GET /v1/users/{id}/status`: 600 req/min per key + 3000 req/min per
  prefix, in its own `users-status` bucket (enforcement checks are
  high-frequency by design).
- `POST /v1/users/sync`: 60 req/min per key + 600 req/min per prefix,
  in the `users` bucket.
- 429 responses include `Retry-After`.
- Worker/notification delivery: webhook timeout 10s, ≤5 attempts.

## Error codes

| Status | Meaning |
|---|---|
| 400 | Invalid JSON or event payload |
| 401 | Missing/invalid API key or bad signature |
| 405 | Wrong method |
| 429 | Rate limited (`Retry-After` header) |
| 500 | Internal error (never leaks details) |

SDK errors surface as `CautioError` with `status` and `code`.

## SDK: webhook verification

```ts
import { verifyWebhookSignature } from "@cautio/sdk";

const ok = verifyWebhookSignature({
  secret: process.env.CAUTIO_WEBHOOK_SECRET!, // whsec_…
  timestamp: req.headers["x-cautio-timestamp"],
  signature: req.headers["x-cautio-signature"],
  rawBody: await req.text(),
});
```

## SDK options & versioning

`apiKey` (required), `baseUrl` (default `https://cautio-web.vercel.app`),
`timeoutMs` (10s, events only), `statusTimeoutMs` (2s, user checks),
`maxRetries` (2 — transport/5xx only, never 4xx, events only),
`signRequests` (default true), `failClosed` + `onError` (status-check
enforcement mode), `dedupeKey` per event. Semver; pre-1.0 minor versions
may add fields.

## Security best practices

- Treat `cau_` secrets like passwords — shown once, store in a secret
  manager, rotate by creating a new key and revoking the old.
- Sign requests in production; keep `occurred_at` honest (server clamps
  extreme values anyway).
- Webhook endpoints: HTTPS, verify signatures, expect retries (≤5).
- Events older than `retention_days` (default 90, configurable 7–3650)
  are purged unless referenced by an open alert.

## Operations

- Events are processed inline right after ingest (bounded `after()`
  work in the request's lifetime); `/api/internal/worker` is a sweep
  invoked once daily by Vercel Cron (`0 3 * * *`, the Hobby-plan
  maximum) for anything missed. Manual run:
  `node apps/web/scripts/process-events.ts`.
- Retention: dry-run `node apps/web/scripts/retention.ts`, apply with
  `--apply` (or `CAUTIO_RETENTION_APPLY=true` on the worker).
- Public status: `/status`.
- Load test: `node apps/web/scripts/load-test.mjs`.
