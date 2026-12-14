# Cautio Developer Documentation

Cautio is a security-event monitoring service: you send events to
`POST /v1/events`, detection rules evaluate them, and alerts are delivered
to your dashboard, webhooks and email.

## Getting started

1. Sign up at the app, verify your email, and create a project
   (onboarding creates one automatically).
2. Open the project → **API keys** → create a key with the `ingest` scope.
   Copy the `cau_…` secret immediately — it is shown once and only its
   bcrypt hash is stored.
3. Install the SDK or call the API directly.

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

## Detection rules

Rules live under **Detection rules**. Supported types:

| Type | Config | Fires when |
|---|---|---|
| `event_threshold` | `event_type`, `window_seconds` (≤86400), `threshold` (≤10000), `severity` | ≥N events of that type in the window |
| `distinct_field_threshold` | + `field` (payload path) | ≥N distinct values of `field` in the window |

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

`apiKey` (required), `baseUrl`, `timeoutMs` (10s), `maxRetries` (2 —
transport/5xx only, never 4xx), `signRequests` (default true),
`dedupeKey` per event. Semver; pre-1.0 minor versions may add fields.

## Security best practices

- Treat `cau_` secrets like passwords — shown once, store in a secret
  manager, rotate by creating a new key and revoking the old.
- Sign requests in production; keep `occurred_at` honest (server clamps
  extreme values anyway).
- Webhook endpoints: HTTPS, verify signatures, expect retries (≤5).
- Events older than `retention_days` (default 90, configurable 7–3650)
  are purged unless referenced by an open alert.

## Operations

- Worker runs every 5 min via scheduled invocation of
  `/api/internal/worker` (Bearer `CRON_SECRET`); manual:
  `node apps/web/scripts/process-events.ts`.
- Retention: dry-run `node apps/web/scripts/retention.ts`, apply with
  `--apply` (or `CAUTIO_RETENTION_APPLY=true` on the worker).
- Public status: `/status`.
- Load test: `node apps/web/scripts/load-test.mjs`.
