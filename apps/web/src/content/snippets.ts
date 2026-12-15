// All code snippets shown on the landing page live here. Verified against
// the real API contract (POST /v1/events) and @cautio/sdk exports — keep in
// sync with packages/sdk/src/index.ts and src/lib/api/events-schema.ts.
// Kept short so the integration card stays compact; what you see is exactly
// what the copy button puts on the clipboard.

export const restCommand = `API="https://cautio-web.vercel.app"
KEY="$CAUTIO_API_KEY"
curl -X POST "$API/v1/events" \\
  -H "Authorization: Bearer $KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"auth.login_failed",
       "severity":"warning",
       "payload":{"username":"u_1"}}'`;

export const sdkSnippet = `import { Cautio } from "@cautio/sdk";

const c = new Cautio({
  apiKey: process.env.CAUTIO_API_KEY,
});

await c.events.ingest({
  type: "auth.login_failed",
  severity: "warning",
  payload: { username: "u_1" },
});`;

export const supabaseSnippet = `import { Cautio } from "@cautio/sdk";

const c = new Cautio({
  apiKey: process.env.CAUTIO_API_KEY, // cau_…
});

// After sign-in succeeds:
if (await c.isBanned(user.id)) {
  await supabase.auth.signOut();
  return deny(); // your 403
}`;
