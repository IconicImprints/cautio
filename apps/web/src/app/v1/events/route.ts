import { createHash } from "node:crypto";
import { apiError, methodNotAllowed } from "@/lib/api/errors";
import { ingestEventSchema } from "@/lib/api/events-schema";
import { parseApiKey } from "@/lib/api/key-format";
import { verifySignature } from "@/lib/api/signing";
import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import { ingestEvent } from "@/lib/api/events";

// Requests may optionally carry X-Cautio-Timestamp + X-Cautio-Signature
// (HMAC-SHA256 over "POST\n/v1/events\n<ts>\n<sha256(body)>" keyed by the API
// secret). Unsigned requests are still accepted for backward compatibility;
// see docs/PROJECT.md for the migration path to required signing.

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

  // Shared, persistent rate limit (atomic upsert in Postgres). Two buckets:
  // a coarse per-prefix ceiling (bounds brute-force/DoS against one key
  // prefix) and a per-secret bucket (an attacker who only knows the prefix
  // cannot drain the legitimate key's allowance).
  const supabase = createSupabaseAnonClient();
  const secretHash = createHash("sha256").update(key.secret).digest("hex").slice(0, 24);
  for (const [bucket, limit] of [
    [`events:prefix:${key.prefix}`, 600],
    [`events:key:${key.prefix}:${secretHash}`, RATE_LIMIT],
  ] as const) {
    const { data: rl, error: rlError } = await supabase.rpc("rate_limit_hit", {
      p_key: bucket,
      p_limit: limit,
      p_window_seconds: RATE_WINDOW_MS / 1000,
    });
    if (rlError) {
      return apiError(500, "internal_error", "Ingestion failed.");
    }
    const r = rl as { allowed: boolean; retry_after: number };
    if (!r.allowed) {
      const res = apiError(
        429,
        "rate_limited",
        "Too many requests. Retry later.",
      );
      res.headers.set("Retry-After", String(r.retry_after));
      return res;
    }
  }

  const rawBody = await request.text();

  // Optional request signing. If either signature header is present, both
  // must verify — a bad signature is rejected, never silently downgraded.
  const ts = request.headers.get("x-cautio-timestamp");
  const sig = request.headers.get("x-cautio-signature");
  if (ts !== null || sig !== null) {
    const ok = verifySignature({
      secret: key.secret,
      method: "POST",
      path: "/v1/events",
      body: rawBody,
      timestamp: ts,
      signature: sig,
    });
    if (!ok) {
      return apiError(401, "unauthorized", "Invalid request signature.");
    }
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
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
