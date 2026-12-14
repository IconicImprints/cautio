import { describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const PRODUCTION_ORIGIN = "https://cautio-web.vercel.app";
const REPO_ROOT = join(__dirname, "..", "..", "..");

async function loadEnv() {
  vi.resetModules();
  for (const k of ["SITE_URL", "SITE_INDEXABLE", "DESIGN_PAGE_ENABLED"]) {
    delete process.env[k];
  }
  const mod = await import("@/lib/env");
  return mod.env;
}

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (["node_modules", ".next", ".git", ".screenshots", "dist"].includes(entry)) {
      continue;
    }
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

describe("canonical domain", () => {
  it("defaults SITE_URL to the Vercel production origin", async () => {
    const env = await loadEnv();
    expect(env.SITE_URL).toBe(PRODUCTION_ORIGIN);
  });

  it("contains no cautio.dev references in shipped source", () => {
    const offenders: string[] = [];
    for (const dir of ["apps/web/src", "apps/web/.env.example", "packages"]) {
      const targets = statSync(join(REPO_ROOT, dir)).isDirectory()
        ? [...walk(join(REPO_ROOT, dir))]
        : [join(REPO_ROOT, dir)];
      for (const file of targets) {
        if (file.endsWith(".test.ts") || file.endsWith(".test.tsx")) continue;
        if (readFileSync(file, "utf8").includes("cautio.dev")) {
          offenders.push(relative(REPO_ROOT, file));
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
