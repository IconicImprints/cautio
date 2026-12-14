import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  headers: vi.fn(),
}));

import { headers } from "next/headers";
import { appOrigin } from "./origin";

const mockHeaders = vi.mocked(headers);

function setHost(host: string | null, proto = "https") {
  mockHeaders.mockResolvedValue({
    get: (name: string) =>
      name === "host" ? host : name === "x-forwarded-proto" ? proto : null,
  } as never);
}

afterEach(() => {
  vi.unstubAllEnvs();
  mockHeaders.mockReset();
});

describe("appOrigin", () => {
  it("always uses SITE_URL in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    setHost("localhost:3000");
    expect(await appOrigin()).toBe("https://cautio-web.vercel.app");
  });

  it("uses localhost host in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    setHost("localhost:3000", "http");
    expect(await appOrigin()).toBe("http://localhost:3000");
  });

  it("uses the team vercel preview pattern", async () => {
    vi.stubEnv("NODE_ENV", "development");
    setHost(
      "cautio-l5oo8c5yd-moulikadeb2012-5789s-projects.vercel.app",
    );
    expect(await appOrigin()).toBe(
      "https://cautio-l5oo8c5yd-moulikadeb2012-5789s-projects.vercel.app",
    );
  });

  it("falls back to SITE_URL for foreign hosts", async () => {
    vi.stubEnv("NODE_ENV", "development");
    setHost("evil.example.com");
    expect(await appOrigin()).toBe("https://cautio-web.vercel.app");
    setHost("cautio-evil.vercel.app"); // not the team pattern
    expect(await appOrigin()).toBe("https://cautio-web.vercel.app");
    setHost(null);
    expect(await appOrigin()).toBe("https://cautio-web.vercel.app");
  });
});
