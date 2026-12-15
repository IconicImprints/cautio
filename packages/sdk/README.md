# @cautio/sdk

TypeScript SDK for sending security events to Cautio (`POST /v1/events`).

## Install

The package is not on npm yet. Install the prerelease tarball from the
GitHub release:

```bash
npm install https://github.com/IconicImprints/cautio/releases/download/sdk-v0.1.0/cautio-sdk-0.1.0.tgz
```

## Usage

```ts
import { Cautio } from "@cautio/sdk";

const cautio = new Cautio({
  apiKey: process.env.CAUTIO_API_KEY!, // cau_… — never hardcode
});

await cautio.events.ingest({
  type: "auth.login_failed",
  severity: "warning",
  source: { provider: "my-application" },
  payload: { reason: "invalid_credentials", ip: "203.0.113.7" },
  dedupeKey: "login-attempt-123", // optional idempotency key
});
// or equivalently: await cautio.ingest({ ...same input })
```

## Options

| Option | Default | Notes |
|---|---|---|
| `apiKey` | — | Required. `cau_` + 43 base64url chars. |
| `baseUrl` | `https://cautio-web.vercel.app` | API origin. |
| `timeoutMs` | `10000` | Per-request timeout. |
| `maxRetries` | `2` | Retries only transport errors and 5xx — never 4xx. |
| `signRequests` | `true` | HMAC-SHA256 request signing (`X-Cautio-Timestamp`, `X-Cautio-Signature`). |
| `statusTimeoutMs` | `2000` | Timeout for user status checks only. |
| `failClosed` | `false` | When true, status-check failures count as banned. |
| `onError` | — | Called with the error when a status check fails. |

## Users & bans

```ts
const status = await cautio.users.getStatus("user_123");
await cautio.users.sync({ externalId: "user_123", email: "u@x.test" });
const banned = await cautio.isBanned("user_123"); // boolean
```

Status checks **fail open** by default: if Cautio is unreachable, rate
limited or slower than `statusTimeoutMs`, `isBanned` returns `false`.
Set `failClosed: true` to treat those failures as banned — safer against
abuse, but everyone is blocked during a Cautio outage. `users.sync`
always throws on failure.

## Errors

`CautioError` carries `status` and `code` from the API error body.

## Security

- Requests are signed by default; disable only for legacy compatibility.
- `dedupeKey` maps to `dedupe_key` for idempotent ingestion.
- The SDK never logs or stores your API key.
