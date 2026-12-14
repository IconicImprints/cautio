import { afterEach, describe, expect, it, vi } from "vitest";

const KEYS = [
  "NODE_ENV",
  "SITE_URL",
  "SITE_INDEXABLE",
  "DESIGN_PAGE_ENABLED",
] as const;

async function loadEnv(env: Record<string, string>) {
  vi.resetModules();
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, env);
  const mod = await import("@/lib/env");
  return mod.env;
}

afterEach(() => {
  vi.resetModules();
  for (const k of KEYS) delete process.env[k];
});

describe("env", () => {
  it("applies safe defaults when nothing is set", async () => {
    const env = await loadEnv({ NODE_ENV: "test" });
    expect(env.SITE_URL).toBe("https://cautio-web.vercel.app");
    expect(env.SITE_INDEXABLE).toBe(false);
    expect(env.DESIGN_PAGE_ENABLED).toBe(false);
    expect(env.NODE_ENV).toBe("test");
  });

  it("parses valid values", async () => {
    const env = await loadEnv({
      NODE_ENV: "production",
      SITE_URL: "https://example.com",
      SITE_INDEXABLE: "true",
      DESIGN_PAGE_ENABLED: "true",
    });
    expect(env.SITE_URL).toBe("https://example.com");
    expect(env.SITE_INDEXABLE).toBe(true);
    expect(env.DESIGN_PAGE_ENABLED).toBe(true);
  });

  it("throws listing variable NAMES only on invalid values", async () => {
    await expect(
      loadEnv({ NODE_ENV: "test", SITE_URL: "not-a-url", SITE_INDEXABLE: "yes" }),
    ).rejects.toThrowError(/SITE_URL.*SITE_INDEXABLE|SITE_INDEXABLE.*SITE_URL/);
    try {
      await loadEnv({ NODE_ENV: "test", SITE_URL: "not-a-url" });
    } catch (e) {
      const msg = (e as Error).message;
      expect(msg).toContain("SITE_URL");
      expect(msg).not.toContain("not-a-url");
    }
  });
});
