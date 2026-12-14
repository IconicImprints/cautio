// All code snippets shown on the landing page live here. Verified against
// the real API contract (POST /v1/events) and @cautio/sdk exports — keep in
// sync with packages/sdk/src/index.ts and src/lib/api/events-schema.ts.

export const restCommand = `curl -X POST "$CAUTIO_API_URL/v1/events" \\
  -H "Authorization: Bearer $CAUTIO_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"auth.login_failed","severity":"warning","source":{"provider":"my-app"},"payload":{"username":"user_123","reason":"invalid_credentials"}}'`;

export const sdkSnippet = `import { Cautio } from "@cautio/sdk";

const cautio = new Cautio({ apiKey: process.env.CAUTIO_API_KEY });

await cautio.events.ingest({
  type: "auth.login_failed",
  severity: "warning",
  source: { provider: "my-app" },
  payload: { username: "user_123", reason: "invalid_credentials" },
});`;
