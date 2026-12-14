// All code snippets shown on the landing page live here so they can be
// re-verified against the real API/SDK shapes in later phases.
// TODO(re-verify): REST request/response shape depends on Phase 6 (API).
// TODO(re-verify): SDK names/signatures depend on Phase 9 (SDK).

export const envSnippet = `CAUTIO_SECRET_KEY=csk_live_...
CAUTIO_API_URL=https://api.cautio.dev`;

export const restSnippet = `curl -X POST "$CAUTIO_API_URL/v1/events" \\
  -H "Authorization: Bearer $CAUTIO_SECRET_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "auth.login_failed",
    "user_id": "user_123",
    "ip": "203.0.113.7"
  }'`;

export const sdkSnippet = `import { Cautio } from "@cautio/sdk";

const cautio = new Cautio(); // reads CAUTIO_SECRET_KEY + CAUTIO_API_URL

export async function loginHandler(credentials: Credentials) {
  const user = await verifyCredentials(credentials); // your auth

  await cautio.track("auth.login_failed", {
    userId: user.id,
    ip: requestIp,
  });

  if (await cautio.isBanned(user.id)) {
    return new Response("Forbidden", { status: 403 });
  }

  return user;
}`;
