import { describe, expect, it, vi } from "vitest";

async function loadPublicEnv() {
  vi.resetModules();
  return import("./env.public");
}

describe("publicEnv", () => {
  it("returns validated values", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
    const { publicEnv } = await loadPublicEnv();
    expect(publicEnv().NEXT_PUBLIC_SUPABASE_URL).toBe(
      "https://x.supabase.co",
    );
  });

  it("throws naming variables only, never values", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not-a-url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const { publicEnv } = await loadPublicEnv();
    let message = "";
    try {
      publicEnv();
    } catch (e) {
      message = String(e);
    }
    expect(message).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(message).toContain("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    expect(message).not.toContain("not-a-url");
    expect(message).not.toContain("sb_publishable");
  });
});
