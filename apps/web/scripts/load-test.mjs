// Load test for the ingest → process pipeline. REAL measurements only.
// Usage: node scripts/load-test.mjs [baseUrl] [eventsPerKey] [concurrency]
// Env: CAUTIO_LOAD_KEY (cau_…) OR creates throwaway keys via Supabase env.
// Reads .env.local for Supabase URL/publishable key; service key fetched
// at runtime like other scripts. Isolated: uses a dedicated "LoadTest"
// project + keys, events are real rows in the dev project.

import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.argv[2] ?? "http://localhost:3000";
const PER_KEY = Number(process.argv[3]) || 40;
const CONCURRENCY = Number(process.argv[4]) || 8;
const KEYS_N = 4;

const env = {};
for (const line of readFileSync(path.join(webRoot, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const U = env.NEXT_PUBLIC_SUPABASE_URL;
const PK = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const REF = new URL(U).hostname.split(".")[0];

function serviceKey() {
  const out = execFileSync(
    process.platform === "win32" ? "supabase.cmd" : "supabase",
    ["projects", "api-keys", "--project-ref", REF, "-o", "json"],
    { cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32" },
  );
  return JSON.parse(out).find((k) => k.name === "service_role").api_key;
}
const SVC = serviceKey();
const H = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };
const H2 = { apikey: PK, "Content-Type": "application/json" };

async function rpc(fn, args, headers) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: "POST", headers, body: JSON.stringify(args),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}

const pct = (arr, p) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

function signedPost(key, i) {
  const body = JSON.stringify({
    type: "load.test",
    severity: "info",
    payload: { i, ts: Date.now() },
    source: { provider: "load-test" },
    dedupe_key: `lt-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
  });
  const ts = Math.floor(Date.now() / 1000);
  const canon = `POST\n/v1/events\n${ts}\n${createHash("sha256").update(body).digest("hex")}`;
  const sig = createHmac("sha256", key).update(canon).digest("hex");
  return fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
      "X-Cautio-Timestamp": String(ts),
      "X-Cautio-Signature": sig,
    },
    body,
  });
}

// --- setup: dedicated user/project/keys ------------------------------------
const email = `loadtest+${Date.now()}@example.invalid`;
await fetch(`${U}/auth/v1/admin/users`, {
  method: "POST", headers: H,
  body: JSON.stringify({ email, password: "load-test-pass-1", email_confirm: true }),
});
const tok = await (await fetch(`${U}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: H2, body: JSON.stringify({ email, password: "load-test-pass-1" }),
})).json();
const AH = { ...H2, Authorization: `Bearer ${tok.access_token}` };
const projectId = (await rpc("create_project", { p_name: "LoadTest", p_environment: "development" }, AH)).data;
const keys = [];
for (let i = 0; i < KEYS_N; i++) {
  const k = (await rpc("create_api_key", { p_project_id: projectId, p_name: `lt${i}`, p_scopes: ["ingest"] }, AH)).data;
  keys.push(k.secret);
}
console.log(`setup: project=${projectId} keys=${KEYS_N}`);

// --- phase A: rate-limit enforcement (single key, burst past 60/min) -------
console.log("\n== Phase A: rate limit (70 rapid requests, 1 key) ==");
{
  const t0 = Date.now();
  const res = await Promise.all(Array.from({ length: 70 }, (_, i) => signedPost(keys[0], i)));
  const codes = {};
  for (const r of res) codes[r.status] = (codes[r.status] ?? 0) + 1;
  console.log(`  statuses: ${JSON.stringify(codes)} in ${Date.now() - t0}ms`);
}

// --- phase B: sustained ingest, N keys x PER_KEY events --------------------
console.log(`\n== Phase B: ingest ${KEYS_N * PER_KEY} events, concurrency ${CONCURRENCY} ==`);
const lat = [];
let ok = 0, err = 0, limited = 0;
const t0 = Date.now();
let idx = 0;
async function worker() {
  while (idx < KEYS_N * PER_KEY) {
    const my = idx++;
    const key = keys[my % KEYS_N];
    const s = Date.now();
    try {
      const r = await signedPost(key, my);
      lat.push(Date.now() - s);
      if (r.status === 202) ok++;
      else if (r.status === 429) limited++;
      else err++;
    } catch {
      err++;
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const elapsed = (Date.now() - t0) / 1000;
console.log(`  ok=${ok} rate_limited=${limited} errors=${err}`);
console.log(`  wall=${elapsed.toFixed(1)}s  rps=${(ok / elapsed).toFixed(1)}`);
console.log(`  latency ms: p50=${pct(lat, 50)} p95=${pct(lat, 95)} p99=${pct(lat, 99)} max=${Math.max(...lat, 0)}`);

// --- phase C: worker drain --------------------------------------------------
console.log("\n== Phase C: worker processing ==");
{
  const s = Date.now();
  const r = await fetch(`${BASE}/api/internal/worker`, {
    headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
  });
  const ms = Date.now() - s;
  const stats = await r.json();
  console.log(`  http=${r.status} wall=${ms}ms`, JSON.stringify(stats));
  if (stats.processed > 0) {
    console.log(`  throughput=${(stats.processed / (stats.durationMs / 1000)).toFixed(1)} events/s (worker-internal)`);
  }
}
console.log("\ndone");
