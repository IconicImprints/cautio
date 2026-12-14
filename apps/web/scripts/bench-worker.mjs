// One-off worker throughput benchmark: seeds N pending events for a test
// project (with one enabled rule so the eval path runs), times the worker.
// Usage: node scripts/bench-worker.mjs [eventCount]
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const SUPABASE_BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";

const env = {};
for (const line of readFileSync(path.join(webRoot, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const BASE = env.NEXT_PUBLIC_SUPABASE_URL;
const REF = new URL(BASE).hostname.split(".")[0];
const svc = JSON.parse(
  execFileSync(SUPABASE_BIN, ["projects", "api-keys", "--project-ref", REF, "-o", "json"], {
    cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32",
  }),
).find((k) => k.name === "service_role").api_key;
const H = { apikey: svc, Authorization: `Bearer ${svc}`, "Content-Type": "application/json" };

const N = Number(process.argv[2] ?? 300);

// find or create a bench project under an existing org
const projects = await (await fetch(`${BASE}/rest/v1/projects?select=id,org_id,name&name=ilike.*bench*`, { headers: H })).json();
let project = projects[0];
if (!project) {
  const orgs = await (await fetch(`${BASE}/rest/v1/organizations?select=id&limit=1`, { headers: H })).json();
  const res = await fetch(`${BASE}/rest/v1/projects`, {
    method: "POST", headers: { ...H, Prefer: "return=representation" },
    body: JSON.stringify({ org_id: orgs[0].id, name: "WorkerBench", environment: "development" }),
  });
  const created = await res.json();
  if (!res.ok) { console.error("project create failed", res.status, JSON.stringify(created)); process.exit(1); }
  project = Array.isArray(created) ? created[0] : created;
}
console.log("project", project.id);

// ensure one enabled event_threshold rule exists
const rules = await (await fetch(`${BASE}/rest/v1/detection_rules?project_id=eq.${project.id}&select=id`, { headers: H })).json();
if (rules.length === 0) {
  await fetch(`${BASE}/rest/v1/detection_rules`, {
    method: "POST", headers: H,
    body: JSON.stringify({
      project_id: project.id, org_id: project.org_id, name: "bench", type: "event_threshold",
      config: { event_type: "bench.ping", window_seconds: 3600, threshold: 100000, severity: "info" },
      enabled: true,
    }),
  });
}

// seed events directly (status pending)
const now = Date.now();
const rows = Array.from({ length: N }, (_, i) => ({
  project_id: project.id, org_id: project.org_id,
  type: "bench.ping", severity: "info",
  occurred_at: new Date(now - (N - i) * 100).toISOString(),
  source: { provider: "bench" }, payload: { i },
  status: "pending",
}));
for (let i = 0; i < rows.length; i += 500) {
  const res = await fetch(`${BASE}/rest/v1/security_events`, {
    method: "POST", headers: { ...H, Prefer: "return=minimal" }, body: JSON.stringify(rows.slice(i, i + 500)),
  });
  if (!res.ok) { console.error("seed failed", res.status, await res.text()); process.exit(1); }
}
console.log(`seeded ${N} events`);

const t0 = Date.now();
const out = execFileSync("node", ["scripts/process-events.ts", "100", "20"], {
  cwd: webRoot, encoding: "utf8", shell: process.platform === "win32",
});
const secs = (Date.now() - t0) / 1000;
console.log(out.trim().split("\n").slice(-3).join("\n"));
console.log(`wall=${secs.toFixed(1)}s  throughput=${(N / secs).toFixed(1)} events/s`);
