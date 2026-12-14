// All code snippets shown on the landing page live here so they can be
// re-verified against the real API/SDK shapes in later phases.
// TODO(re-verify): REST request/response shape depends on Phase 6 (API).
// TODO(re-verify): SDK names/signatures depend on Phase 9 (SDK).

export const restCommand = `curl -X POST "$CAUTIO_API_URL/v1/events" -H "Authorization: Bearer $CAUTIO_SECRET_KEY" -H "Content-Type: application/json" -d '{"type":"auth.login_failed","user_id":"user_123","ip":"203.0.113.7"}'`;

export const sdkSnippet = `await cautio.track("auth.login_failed", { userId, ip });
if (await cautio.isBanned(userId)) return deny();`;
