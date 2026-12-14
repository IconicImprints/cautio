// Phase 9 private-beta simulation: two independent orgs, realistic auth
// events, isolation checks, detection -> alerts -> notification deliveries,
// feedback, key revocation, and worker stale-claim recovery.
// Requires `next start` on :3000 (or BASE_URL). Uses synthetic accounts only.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

const env = {};
for (const line of readFileSync(path.join(webRoot, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const SUPA = env.NEXT_PUBLIC_SUPABASE_URL;
const PUB = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const REF = new URL(SUPA).hostname.split(".")[0];
const BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";
const keys = JSON.parse(execFileSync(BIN, ["projects", "api-keys", "--project-ref", REF, "-o", "json"], {
  cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32",
}));
const SVC = keys.find((k) => k.name === "service_role").api_key;
const H_SVC = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };
const H_PUB = { apikey: PUB, "Content-Type": "application/json" };

let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) pass++; else fail++; console.log(`  ${c ? "PASS" : "FAIL"} ${n} ${x}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function makeOrg(tag) {
  const email = `beta9-${tag}-${Date.now()}@example.invalid`;
  const password = "beta-sim-password-1";
  const user = await (await fetch(`${SUPA}/auth/v1/admin/users`, {
    method: "POST", headers: H_SVC,
    body: JSON.stringify({ email, password, email_confirm: true }),
  })).json();
  const token = (await (await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: H_PUB, body: JSON.stringify({ email, password }),
  })).json()).access_token;
  const H = { apikey: PUB, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const rpc = (fn, args) => fetch(`${SUPA}/rest/v1/rpc/${fn}`, { method: "POST", headers: H, body: JSON.stringify(args) })
    .then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
  const rest = (q) => fetch(`${SUPA}/rest/v1/${q}`, { headers: H }).then((r) => r.json());
  // create_project auto-provisions the org ("My workspace") on first use.
  const projectId = (await rpc("create_project", { p_name: `Proj ${tag}`, p_environment: "development" })).data;
  const apiKey = (await rpc("create_api_key", { p_project_id: projectId, p_name: "prod", p_scopes: ["ingest"] })).data;
  const ruleId = (await rpc("create_detection_rule", {
    p_project_id: projectId, p_name: "brute force", p_type: "event_threshold",
    p_config: { event_type: "auth.login_failed", window_minutes: 15, threshold: 3, severity: "warning" },
    p_enabled: true,
  })).data;
  return { userId: user.id, email, H, rpc, rest, projectId, apiKey, ruleId };
}

async function ingest(key, type, severity = "info", payload = {}, occurredAt) {
  const body = JSON.stringify({
    type, severity,
    source: { provider: "beta-sim" },
    payload,
    ...(occurredAt ? { occurred_at: occurredAt } : {}),
  });
  const res = await fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body,
  });
  return res.status;
}

const runWorker = () => execFileSync("node", ["scripts/process-events.ts", "200", "10"], {
  cwd: webRoot, encoding: "utf8", shell: process.platform === "win32",
});

console.log("== setup: two independent orgs ==");
const A = await makeOrg("A");
const B = await makeOrg("B");
check("org A project+key+rule", !!A.projectId && !!A.apiKey?.secret && !!A.ruleId);
check("org B project+key+rule", !!B.projectId && !!B.apiKey?.secret && !!B.ruleId);
check("distinct projects", A.projectId !== B.projectId);

console.log("== event ingestion (realistic auth events) ==");
// A: 1 success + 4 failures; B: 1 success + 2 failures (below threshold).
check("A login_success 202", (await ingest(A.apiKey.secret, "auth.login_success", "info", { username: "alice" })) === 202);
for (let i = 0; i < 4; i++) {
  check(`A login_failed #${i + 1} 202`, (await ingest(A.apiKey.secret, "auth.login_failed", "warning", { username: "alice", ip: `198.51.100.${i + 1}`, reason: "invalid_credentials" })) === 202);
}
check("B login_success 202", (await ingest(B.apiKey.secret, "auth.login_success", "info", { username: "bob" })) === 202);
for (let i = 0; i < 2; i++) {
  check(`B login_failed #${i + 1} 202`, (await ingest(B.apiKey.secret, "auth.login_failed", "warning", { username: "bob", ip: `198.51.100.${i + 10}` })) === 202);
}
// Invalid key rejected.
check("bad key -> 401", (await ingest("cau_" + "x".repeat(43), "auth.login_failed")) === 401);

console.log("== tenant isolation ==");
const aEvents = await A.rest(`security_events?project_id=eq.${A.projectId}&select=id`);
const bSeesA = await B.rest(`security_events?project_id=eq.${A.projectId}&select=id`);
check("A sees own 5 events", Array.isArray(aEvents) && aEvents.length === 5, `got ${aEvents?.length}`);
check("B cannot read A's events", Array.isArray(bSeesA) ? bSeesA.length === 0 : bSeesA === "" || bSeesA === null, JSON.stringify(bSeesA).slice(0, 80));

console.log("== worker processing ==");
const wout = runWorker();
console.log(wout.trim().split("\n").slice(-2).join("\n"));
await sleep(500);

const aAlerts = await A.rest(`alerts?project_id=eq.${A.projectId}&select=id,severity,title`);
const bAlerts = await B.rest(`alerts?project_id=eq.${B.projectId}&select=id`);
check("A got alerts (4 failures, threshold 3)", Array.isArray(aAlerts) && aAlerts.length >= 1, `got ${aAlerts?.length}`);
check("B got no alerts (below threshold)", Array.isArray(bAlerts) && bAlerts.length === 0, `got ${bAlerts?.length}`);

console.log("== notification deliveries recorded ==");
// A webhook -> deliveries rows enqueued for each alert.
const hook = await A.rpc("create_webhook", {
  p_project_id: A.projectId, p_url: "https://webhook.site/00000000-0000-0000-0000-000000000000",
  p_events: ["alert.created"],
});
check("webhook created", hook.status === 200, JSON.stringify(hook.data).slice(0, 80));
// Re-run worker to drain deliveries for the new webhook? Deliveries were
// enqueued at alert time (before webhook existed) — create a second alert
// burst to exercise enqueue+delivery.
for (let i = 0; i < 3; i++) await ingest(A.apiKey.secret, "auth.login_failed", "warning", { username: "alice", ip: `203.0.113.${i}` });
runWorker();
await sleep(1000);
const deliveries = await fetch(`${SUPA}/rest/v1/notification_deliveries?project_id=eq.${A.projectId}&select=status,channel,attempts`, { headers: H_SVC }).then(r => r.json());
check("delivery rows exist for org A", Array.isArray(deliveries) && deliveries.length > 0, `got ${deliveries?.length}`);
check("deliveries attempted (attempts>0 or terminal status)", Array.isArray(deliveries) && deliveries.every(d => d.attempts > 0 || ["sent", "failed", "skipped"].includes(d.status)), JSON.stringify(deliveries).slice(0, 120));

console.log("== feedback ==");
const fb = await A.rpc("submit_beta_feedback", { p_kind: "integration", p_message: "beta sim feedback", p_project_id: A.projectId, p_page: "/app" });
check("feedback submitted", fb.status === 200);
const fbRead = await A.rest(`beta_feedback?project_id=eq.${A.projectId}&select=id`);
check("feedback visible to org member", Array.isArray(fbRead) && fbRead.length >= 1);
const fbCross = await B.rest(`beta_feedback?project_id=eq.${A.projectId}&select=id`);
check("feedback not visible cross-org", Array.isArray(fbCross) ? fbCross.length === 0 : true);

console.log("== API key revocation ==");
const keysA = await A.rest(`api_keys?project_id=eq.${A.projectId}&select=id,name`);
check("key listed", Array.isArray(keysA) && keysA.length >= 1);
const revoke = await A.rpc("revoke_api_key", { p_key_id: keysA[0].id });
check("key revoked", [200, 204].includes(revoke.status), `status=${revoke.status}`);
check("revoked key ingest -> 401", (await ingest(A.apiKey.secret, "auth.login_failed")) === 401);

console.log("== worker stale-claim recovery ==");
// Simulate a crashed worker: mark an event 'processing' with an old claim.
const orphan = await ingest(B.apiKey.secret, "auth.login_failed", "warning", { username: "bob" });
check("orphan event ingested", orphan === 202);
await sleep(300);
// force-claim it then age the claim beyond the 5-minute stale window
await fetch(`${SUPA}/rest/v1/rpc/claim_security_events`, { method: "POST", headers: H_SVC, body: JSON.stringify({ p_limit: 500 }) });
await fetch(`${SUPA}/rest/v1/security_events?project_id=eq.${B.projectId}&status=eq.processing`, {
  method: "PATCH", headers: H_SVC,
  body: JSON.stringify({ claimed_at: new Date(Date.now() - 10 * 60_000).toISOString() }),
});
runWorker();
const bEvents = await B.rest(`security_events?project_id=eq.${B.projectId}&select=status`);
check("stale-claimed event recovered", Array.isArray(bEvents) && bEvents.every(e => e.status === "processed"), JSON.stringify(bEvents?.map(e => e.status)));

// cleanup synthetic users
for (const u of [A, B]) {
  await fetch(`${SUPA}/auth/v1/admin/users/${u.userId}`, { method: "DELETE", headers: H_SVC });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
