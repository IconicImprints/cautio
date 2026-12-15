import "server-only";

import { createHash } from "node:crypto";
import { apiError } from "./errors";
import { parseApiKey, type ParsedApiKey } from "./key-format";
import { createSupabaseAnonClient } from "@/lib/supabase/anon";

const RATE_LIMIT = 60;
const PREFIX_LIMIT = 600;
const RATE_WINDOW_SECONDS = 60;

export interface BucketLimits {
  /** Requests per minute per full API key. */
  keyLimit?: number;
  /** Requests per minute per key prefix (all secrets under one prefix). */
  prefixLimit?: number;
}

export function extractApiKey(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return request.headers.get("x-api-key");
}

/**
 * Shared API-key auth + rate limit for /v1 machine endpoints. Returns the
 * parsed key, or a Response to return immediately (401/429/500).
 */
export async function authenticateApiKey(
  request: Request,
  bucketPrefix: string,
  limits: BucketLimits = {},
): Promise<ParsedApiKey | Response> {
  const keyLimit = limits.keyLimit ?? RATE_LIMIT;
  const prefixLimit = limits.prefixLimit ?? PREFIX_LIMIT;
  const key = parseApiKey(extractApiKey(request));
  if (!key) {
    return apiError(401, "unauthorized", "Invalid API key.");
  }

  const supabase = createSupabaseAnonClient();
  const secretHash = createHash("sha256")
    .update(key.secret)
    .digest("hex")
    .slice(0, 24);
  for (const [bucket, limit] of [
    [`${bucketPrefix}:prefix:${key.prefix}`, prefixLimit],
    [`${bucketPrefix}:key:${key.prefix}:${secretHash}`, keyLimit],
  ] as const) {
    const { data: rl, error: rlError } = await supabase.rpc("rate_limit_hit", {
      p_key: bucket,
      p_limit: limit,
      p_window_seconds: RATE_WINDOW_SECONDS,
    });
    if (rlError) {
      return apiError(500, "internal_error", "Request failed.");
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
  return key;
}
