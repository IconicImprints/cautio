// Event processing worker (manual/CLI entry point).
// Usage: node scripts/process-events.ts [batchSize] [maxBatches]
// The service key is fetched at runtime into memory only — never stored.
// The same core runs on a schedule via /api/internal/worker (Vercel Cron).

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runWorker } from "../src/lib/worker/run.ts";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const SUPABASE_BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";
const SPAWN_OPTS = {
  cwd: repoRoot,
  encoding: "utf8" as const,
  stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"],
  shell: process.platform === "win32",
};

function envLocal(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(path.join(webRoot, ".env.local"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
}

const env = envLocal();
const URL_BASE = env.NEXT_PUBLIC_SUPABASE_URL!;
const REF = new URL(URL_BASE).hostname.split(".")[0]!;

let svc: string | undefined;
function serviceKey(): string {
  if (svc) return svc;
  const out = execFileSync(
    SUPABASE_BIN,
    ["projects", "api-keys", "--project-ref", REF, "-o", "json"],
    SPAWN_OPTS,
  );
  const keys = JSON.parse(out) as { name: string; api_key: string }[];
  svc = keys.find((k) => k.name === "service_role")!.api_key;
  return svc!;
}

const stats = await runWorker({
  supabaseUrl: URL_BASE,
  serviceKey: serviceKey(),
  batchSize: Number(process.argv[2]) || 50,
  maxBatches: Number(process.argv[3]) || 20,
  log: (m) => console.log(m),
});

console.log(
  `done: processed=${stats.processed} failed=${stats.failed} alerts=${stats.alerts} ` +
    `notify_sent=${stats.notificationsSent} notify_failed=${stats.notificationsFailed} ` +
    `ms=${stats.durationMs}${stats.error ? ` error=${stats.error}` : ""}`,
);
if (stats.error) process.exit(1);
