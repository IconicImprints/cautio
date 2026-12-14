import { describe, expect, it } from "vitest";
import { maskEmail } from "./pending-email";
import { friendlyRpcError } from "./rpc-errors";

describe("maskEmail", () => {
  it("masks the local part", () => {
    expect(maskEmail("john.doe@example.com")).toBe("j***@example.com");
    expect(maskEmail("a@b.co")).toBe("a***@b.co");
  });
  it("handles malformed input", () => {
    expect(maskEmail("no-at-sign")).toBe("***");
    expect(maskEmail("@example.com")).toBe("***");
  });
});

describe("friendlyRpcError", () => {
  it("maps known Postgres errors", () => {
    expect(friendlyRpcError("project_name_taken")).toContain("already exists");
    expect(friendlyRpcError("project_limit_reached")).toContain("5 projects");
    expect(friendlyRpcError("email_not_confirmed")).toContain("verify");
    expect(friendlyRpcError("invalid_environment")).toContain("environment");
    expect(friendlyRpcError("invalid_project_name")).toContain("name");
    expect(friendlyRpcError("not_authenticated")).toContain("sign in");
  });
  it("wraps errors in message text and defaults unknowns", () => {
    expect(
      friendlyRpcError('{"message":"project_name_taken"}'),
    ).toContain("already exists");
    expect(friendlyRpcError("some other failure")).toBe(
      "Something went wrong. Please try again.",
    );
    expect(friendlyRpcError(undefined)).toBe(
      "Something went wrong. Please try again.",
    );
  });
});
