# @cautio/sdk

TypeScript SDK for sending security events to Cautio (`POST /v1/events`).

## Install

```bash
npm install @cautio/sdk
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

## Errors

`CautioError` carries `status` and `code` from the API error body.

## Security

- Requests are signed by default; disable only for legacy compatibility.
- `dedupeKey` maps to `dedupe_key` for idempotent ingestion.
- The SDK never logs or stores your API key.
