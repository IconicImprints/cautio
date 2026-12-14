import { describe, expect, it } from "vitest";
import { GET, POST } from "./route";

describe("GET /v1/health", () => {
  it("returns 200 {status:ok} with no-store and JSON content type", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Content-Type")).toContain("application/json");
    expect(await res.json()).toEqual({ status: "ok" });
  });
});

describe("other methods", () => {
  it("POST returns 405 with Allow and error shape", async () => {
    const res = POST();
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("GET");
    expect(await res.json()).toEqual({
      error: {
        code: "method_not_allowed",
        message: "Method not allowed. Allowed: GET.",
      },
    });
  });
});
