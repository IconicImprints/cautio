// Event retention purge. DRY-RUN BY DEFAULT — pass --apply to delete.
// Usage: node scripts/retention.ts [--apply] [--limit N]
// Runs per project via purge_project_events (service role bypass; audited
// only for user-initiated calls). Never run --apply against production
// without explicit authorization.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const SUPABASE_BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";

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
const apply = process.argv.includes("--apply");
const limitArg = process.argv.indexOf("--limit");
const limit = limitArg > -1 ? Number(process.argv[limitArg + 1]) || 500 : 500;

const out = execFileSync(
  SUPABASE_BIN,
  ["projects", "api-keys", "--project-ref", REF, "-o", "json"],
  { cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32" },
);
const svc = (JSON.parse(out) as { name: string; api_key: string }[]).find(
  (k) => k.name === "service_role",
)!.api_key;
const H = {
  apikey: svc,
  Authorization: `Bearer ${svc}`,
  "Content-Type": "application/json",
};

async function rpc(fn: string, args: Record<string, unknown>) {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: H,
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${fn} -> ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

const projects = (await (
  await fetch(`${URL_BASE}/rest/v1/projects?select=id,name&limit=500`, { headers: H })
).json()) as { id: string; name: string }[];

console.log(`${apply ? "APPLY" : "DRY-RUN"}: ${projects.length} project(s), limit ${limit}`);
let total = 0;
for (const p of projects) {
  const r = (await rpc("purge_project_events", {
    p_project_id: p.id,
    p_dry_run: !apply,
    p_limit: limit,
  })) as { affected: number; cutoff: string };
  total += r.affected;
  console.log(`  ${p.name}: ${r.affected} event(s) ${apply ? "deleted" : "eligible"} (cutoff ${r.cutoff.slice(0, 10)})`);
}
console.log(`done: ${total} event(s) ${apply ? "deleted" : "would be deleted"}`);
