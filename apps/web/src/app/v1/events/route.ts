import { apiError, methodNotAllowed } from "@/lib/api/errors";
import { ingestEventSchema } from "@/lib/api/events-schema";
import { parseApiKey } from "@/lib/api/key-format";
import { rateLimit } from "@/lib/api/rate-limit";
import { ingestEvent } from "@/lib/api/events";

// Phase 4 foundation endpoint — functional but not yet production-hardened
// (per-instance rate limiting, no request signing). Documented in
// docs/PROJECT.md.

const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;

function extractKey(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return request.headers.get("x-api-key");
}

export async function POST(request: Request) {
  const raw = extractKey(request);
  const key = parseApiKey(raw);
  if (!key) {
    return apiError(401, "unauthorized", "Invalid API key.");
  }

  const limit = rateLimit(`events:${key.prefix}`, RATE_LIMIT, RATE_WINDOW_MS);
  if (!limit.ok) {
    const res = apiError(
      429,
      "rate_limited",
      "Too many requests. Retry later.",
    );
    res.headers.set("Retry-After", String(limit.retryAfter));
    return res;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "bad_request", "Request body must be JSON.");
  }
  const parsed = ingestEventSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "bad_request", "Invalid event payload.");
  }

  try {
    const result = await ingestEvent(key.prefix, key.secret, parsed.data);
    if (result.unauthorized) {
      return apiError(401, "unauthorized", "Invalid API key.");
    }
    return Response.json(
      { event_id: result.eventId, deduplicated: result.eventId === null },
      { status: 202, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    // Never leak internals; the secret is not logged anywhere.
    return apiError(500, "internal_error", "Ingestion failed.");
  }
}

const notAllowed = () => methodNotAllowed("POST");

export {
  notAllowed as GET,
  notAllowed as PUT,
  notAllowed as PATCH,
  notAllowed as DELETE,
  notAllowed as OPTIONS,
};
