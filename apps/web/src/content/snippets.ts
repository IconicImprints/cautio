// All code snippets shown on the landing page live here. Verified against
// the real API contract (POST /v1/events) and @cautio/sdk exports — keep in
// sync with packages/sdk/src/index.ts and src/lib/api/events-schema.ts.
// Lines are kept short so the integration card never needs a scrollbar;
// the snippets still wrap safely via .code-soft-wrap.

export const restCommand = `API="https://cautio-web.vercel.app"

curl -X POST "$API/v1/events" \\
  -H "Authorization: Bearer $CAUTIO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "auth.login_failed",
    "severity": "warning",
    "source": { "provider": "my-app" },
    "payload": {
      "username": "user_123",
      "reason": "invalid_credentials"
    }
  }'`;

export const sdkSnippet = `import { Cautio } from "@cautio/sdk";

// Server-side only. API keys start with "cau_".
const cautio = new Cautio({
  apiKey: process.env.CAUTIO_API_KEY,
  // baseUrl: "http://localhost:3000", // local dev only
});

await cautio.events.ingest({
  type: "auth.login_failed",
  severity: "warning",
  source: { provider: "my-app" },
  payload: {
    username: "user_123",
    reason: "invalid_credentials",
  },
});`;
