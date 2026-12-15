import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const srcRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      yield* walk(full);
    } else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(".test.ts") && !entry.endsWith(".test.tsx")) {
      yield full;
    }
  }
}

describe("static security scans", () => {
  it("never uses auth.getSession() for authorization", () => {
    const offenders: string[] = [];
    for (const file of walk(srcRoot)) {
      const content = readFileSync(file, "utf8");
      if (/\.getSession\s*\(/.test(content)) {
        offenders.push(path.relative(srcRoot, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("never references service-role keys or secrets in src/", () => {
    // Server-only exceptions: route handlers that run exclusively on the
    // server (never bundled to the client) may read SUPABASE_SERVICE_ROLE_KEY.
    const ALLOWLIST = new Set([
      path.join("app", "api", "internal", "worker", "route.ts"),
      path.join("app", "v1", "events", "route.ts"),
    ]);
    const offenders: string[] = [];
    for (const file of walk(srcRoot)) {
      const rel = path.relative(srcRoot, file);
      if (ALLOWLIST.has(rel)) continue;
      const content = readFileSync(file, "utf8");
      if (
        /service_role|sb_secret|SUPABASE_SERVICE/.test(content)
      ) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("service-role env is only read by server-only modules", () => {
    const offenders: string[] = [];
    for (const file of walk(srcRoot)) {
      const content = readFileSync(file, "utf8");
      const rel = path.relative(srcRoot, file);
      if (/^["']use client["']/.test(content.trimStart())) {
        if (/service_role|SUPABASE_SERVICE|sb_secret/.test(content)) {
          offenders.push(`${rel}: "use client" file references service-role secrets`);
        }
        continue;
      }
      if (/SUPABASE_SERVICE_ROLE_KEY/.test(content) &&
          !/import\s+["']server-only["']/.test(content)) {
        offenders.push(`${rel}: missing import "server-only"`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
