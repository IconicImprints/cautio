import { describe, expect, it } from "vitest";
import { apiError, methodNotAllowed } from "./errors";

describe("apiError", () => {
  it("returns the standard error shape", async () => {
    const res = apiError(400, "bad_request", "Missing field.");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: { code: "bad_request", message: "Missing field." },
    });
  });
});

describe("methodNotAllowed", () => {
  it("returns 405 with Allow header and error shape", async () => {
    const res = methodNotAllowed("GET");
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
