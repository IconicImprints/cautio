import { describe, expect, it } from "vitest";
import {
  API_KEY_PATTERN,
  API_KEY_PREFIX_LENGTH,
  parseApiKey,
} from "./key-format";
import { rateLimit, resetRateLimits } from "./rate-limit";
import { ingestEventSchema } from "./events-schema";

// A syntactically valid key: cau_ + 43 base64url chars.
const VALID_KEY = `cau_${"a".repeat(43)}`;

describe("parseApiKey", () => {
  it("accepts a well-formed key and splits prefix/secret", () => {
    const parsed = parseApiKey(VALID_KEY);
    expect(parsed).not.toBeNull();
    expect(parsed!.prefix).toBe(VALID_KEY.slice(0, API_KEY_PREFIX_LENGTH));
    expect(parsed!.secret).toBe(VALID_KEY);
    expect(parsed!.prefix).toHaveLength(12);
  });

  it("rejects malformed keys", () => {
    for (const bad of [
      null,
      undefined,
      "",
      "   ",
      "cau_short",
      VALID_KEY.slice(0, -1), // too short
      `${VALID_KEY}x`, // too long
      VALID_KEY.replace("cau_", "cb_"),
      VALID_KEY.replace(/.$/, "+"), // '+' not base64url
      VALID_KEY.replace(/.$/, "="),
      `Bearer ${VALID_KEY}`, // header value must be stripped by caller
    ]) {
      expect(parseApiKey(bad), String(bad)).toBeNull();
    }
    // Mixed case is fine — base64url allows A-Z.
    expect(parseApiKey(`cau_${"B".repeat(43)}`)).not.toBeNull();
  });

  it("pattern requires exactly 43 base64url chars after cau_", () => {
    expect(API_KEY_PATTERN.test(`cau_${"A".repeat(43)}`)).toBe(true);
    expect(API_KEY_PATTERN.test(`cau_${"A".repeat(42)}`)).toBe(false);
    expect(API_KEY_PATTERN.test(`cau_${"A".repeat(44)}`)).toBe(false);
  });
});

describe("rateLimit", () => {
  it("allows up to the limit then blocks with retryAfter", () => {
    resetRateLimits();
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) {
      expect(rateLimit("k", 3, 60_000, t0).ok).toBe(true);
    }
    const blocked = rateLimit("k", 3, 60_000, t0 + 1_000);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
  });

  it("resets after the window", () => {
    resetRateLimits();
    const t0 = 2_000_000;
    rateLimit("k", 1, 1_000, t0);
    expect(rateLimit("k", 1, 1_000, t0 + 500).ok).toBe(false);
    expect(rateLimit("k", 1, 1_000, t0 + 1_001).ok).toBe(true);
  });

  it("buckets are independent", () => {
    resetRateLimits();
    const t0 = 3_000_000;
    rateLimit("a", 1, 60_000, t0);
    expect(rateLimit("a", 1, 60_000, t0).ok).toBe(false);
    expect(rateLimit("b", 1, 60_000, t0).ok).toBe(true);
  });
});

describe("ingestEventSchema", () => {
  it("accepts a minimal valid event", () => {
    const r = ingestEventSchema.safeParse({
      type: "auth.login_failed",
      severity: "warning",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.payload).toEqual({});
      expect(r.data.source).toEqual({});
    }
  });

  it("rejects bad severity, empty type, oversized fields", () => {
    expect(
      ingestEventSchema.safeParse({ type: "x", severity: "fatal" }).success,
    ).toBe(false);
    expect(
      ingestEventSchema.safeParse({ type: "  ", severity: "info" }).success,
    ).toBe(false);
    expect(
      ingestEventSchema.safeParse({ type: "x".repeat(121), severity: "info" })
        .success,
    ).toBe(false);
    expect(
      ingestEventSchema.safeParse({
        type: "x",
        severity: "info",
        dedupe_key: "d".repeat(201),
      }).success,
    ).toBe(false);
    expect(
      ingestEventSchema.safeParse({
        type: "x",
        severity: "info",
        occurred_at: "not-a-date",
      }).success,
    ).toBe(false);
  });
});
