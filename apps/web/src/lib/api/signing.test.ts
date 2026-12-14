import { describe, expect, it } from "vitest";
import { signRequest, verifySignature } from "./signing";

const SECRET = "cau_testsecret";
const NOW = 1_800_000_000;

describe("request signing", () => {
  it("round-trips a valid signature", () => {
    const { timestamp, signature } = signRequest(
      SECRET,
      "POST",
      "/v1/events",
      '{"a":1}',
      NOW,
    );
    expect(
      verifySignature({
        secret: SECRET,
        method: "POST",
        path: "/v1/events",
        body: '{"a":1}',
        timestamp: String(timestamp),
        signature,
        nowSeconds: NOW,
      }),
    ).toBe(true);
  });

  it("rejects tampered body, wrong secret, and stale timestamps", () => {
    const { timestamp, signature } = signRequest(
      SECRET,
      "POST",
      "/v1/events",
      '{"a":1}',
      NOW,
    );
    const base = {
      secret: SECRET,
      method: "POST",
      path: "/v1/events",
      body: '{"a":1}',
      timestamp: String(timestamp),
      signature,
      nowSeconds: NOW,
    };
    expect(verifySignature({ ...base, body: '{"a":2}' })).toBe(false);
    expect(verifySignature({ ...base, secret: "other" })).toBe(false);
    expect(verifySignature({ ...base, nowSeconds: NOW + 301 })).toBe(false);
    expect(verifySignature({ ...base, signature: null })).toBe(false);
    expect(verifySignature({ ...base, timestamp: "abc" })).toBe(false);
  });
});
