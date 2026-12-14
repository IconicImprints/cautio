// HMAC request signing for /v1/events and outbound webhook deliveries.
// Canonical form: "<METHOD>\n<path>\n<unixSeconds>\n<sha256hex(body)>"
// Signature: hex HMAC-SHA256(secret, canonical). Constant-time compare.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_TOLERANCE_SECONDS = 300;

export function canonicalString(
  method: string,
  path: string,
  timestamp: number,
  body: string,
): string {
  const bodyHash = createHash("sha256").update(body).digest("hex");
  return `${method.toUpperCase()}\n${path}\n${timestamp}\n${bodyHash}`;
}

export function signPayload(secret: string, canonical: string): string {
  return createHmac("sha256", secret).update(canonical).digest("hex");
}

export function signRequest(
  secret: string,
  method: string,
  path: string,
  body: string,
  timestamp = Math.floor(Date.now() / 1000),
): { timestamp: number; signature: string } {
  return {
    timestamp,
    signature: signPayload(secret, canonicalString(method, path, timestamp, body)),
  };
}

// Returns true only for a valid, fresh signature. Never throws.
export function verifySignature(opts: {
  secret: string;
  method: string;
  path: string;
  body: string;
  timestamp: string | null;
  signature: string | null;
  nowSeconds?: number;
}): boolean {
  const { secret, method, path, body, timestamp, signature } = opts;
  if (!timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isInteger(ts) || ts <= 0) return false;
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const expected = Buffer.from(
    signPayload(secret, canonicalString(method, path, ts, body)),
    "utf8",
  );
  const got = Buffer.from(signature, "utf8");
  if (expected.length !== got.length) return false;
  return timingSafeEqual(expected, got);
}
