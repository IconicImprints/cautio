import { describe, expect, it } from "vitest";
import { isAllowedWebhookUrl, isPublicIp } from "./webhook-url";

describe("isPublicIp", () => {
  it("blocks private, loopback, link-local and reserved ranges", () => {
    for (const ip of [
      "10.0.0.1",
      "172.16.0.1",
      "192.168.1.1",
      "127.0.0.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "fc00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "2001:db8::1",
    ]) {
      expect(isPublicIp(ip), ip).toBe(false);
    }
  });
  it("allows public addresses", () => {
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("1.1.1.1")).toBe(true);
    expect(isPublicIp("2606:4700:4700::1111")).toBe(true);
  });
});

describe("isAllowedWebhookUrl", () => {
  it("allows public https endpoints", () => {
    expect(isAllowedWebhookUrl("https://hooks.example.com/cautio")).toBe(true);
    expect(isAllowedWebhookUrl("http://example.com:8080/hook")).toBe(true);
  });
  it("blocks internal and unsafe targets", () => {
    for (const u of [
      "http://localhost/hook",
      "http://127.0.0.1/hook",
      "http://10.1.2.3/hook",
      "http://192.168.0.1/hook",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/hook",
      "ftp://example.com/hook",
      "https://user:pass@example.com/hook",
      "https://db.internal/hook",
      "https://printer.local/hook",
      "not-a-url",
    ]) {
      expect(isAllowedWebhookUrl(u), u).toBe(false);
    }
  });
});
