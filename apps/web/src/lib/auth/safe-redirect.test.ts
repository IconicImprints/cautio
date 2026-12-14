import { describe, expect, it } from "vitest";
import { sanitizeNext } from "./safe-redirect";

describe("sanitizeNext", () => {
  it("allows safe same-origin paths", () => {
    expect(sanitizeNext("/app")).toBe("/app");
    expect(sanitizeNext("/app/abc-123")).toBe("/app/abc-123");
    expect(sanitizeNext("/onboarding")).toBe("/onboarding");
    expect(sanitizeNext("/reset-password")).toBe("/reset-password");
    expect(sanitizeNext("/app?tab=events")).toBe("/app?tab=events");
    expect(sanitizeNext("/app/x#frag")).toBe("/app/x#frag");
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(sanitizeNext("https://evil.com")).toBe("/app");
    expect(sanitizeNext("//evil.com")).toBe("/app");
    expect(sanitizeNext("/\\evil.com")).toBe("/app");
    expect(sanitizeNext("https://cautio-web.vercel.app/app")).toBe("/app");
  });

  it("rejects javascript and data schemes", () => {
    expect(sanitizeNext("javascript:alert(1)")).toBe("/app");
    expect(sanitizeNext("data:text/html,x")).toBe("/app");
  });

  it("rejects encoded variants", () => {
    expect(sanitizeNext("%2f%2fevil.com")).toBe("/app");
    expect(sanitizeNext("%2F%2Fevil.com")).toBe("/app");
    expect(sanitizeNext("/%2f%2fevil.com")).toBe("/app");
    expect(sanitizeNext("%252f%252fevil.com")).toBe("/app");
    expect(sanitizeNext("javascript%3aalert(1)")).toBe("/app");
  });

  it("rejects traversal and non-allowlisted prefixes", () => {
    expect(sanitizeNext("/../etc/passwd")).toBe("/app");
    expect(sanitizeNext("/admin")).toBe("/app");
    expect(sanitizeNext("/login")).toBe("/app");
    expect(sanitizeNext("/design")).toBe("/app");
    expect(sanitizeNext("/appx")).toBe("/app"); // prefix must be path-boundary
    expect(sanitizeNext("application")).toBe("/app");
  });

  it("rejects empty, missing, and over-length values", () => {
    expect(sanitizeNext(null)).toBe("/app");
    expect(sanitizeNext(undefined)).toBe("/app");
    expect(sanitizeNext("")).toBe("/app");
    expect(sanitizeNext("/".repeat(201))).toBe("/app");
    expect(sanitizeNext(`/app/${"a".repeat(300)}`)).toBe("/app");
  });

  it("rejects control characters", () => {
    expect(sanitizeNext("/app\t/evil")).toBe("/app");
    expect(sanitizeNext("/app\n/evil")).toBe("/app");
    expect(sanitizeNext("/app%09/evil")).toBe("/app");
  });

  it("rejects backslashes anywhere", () => {
    expect(sanitizeNext("/app\\..\\admin")).toBe("/app");
    expect(sanitizeNext("/app%5c..%5cadmin")).toBe("/app");
  });
});
