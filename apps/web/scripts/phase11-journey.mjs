// Phase 11 developer-journey verification. Runs the full API-level path a
// beta developer follows, against `next start` on :3000 and the linked dev
// Supabase project. Synthetic data only.
// Prereq: packages/sdk packed (npm pack) and installed in a consumer dir;
// set SDK_CONSUMER_DIR to that dir (defaults to a temp install we create).
import { execFileSync } from "node:child_process";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const CRON = process.env.CRON_SECRET ?? "phase11-journey-secret";

const env = {};
for (const line of readFileSync(path.join(webRoot, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const SUPA = env.NEXT_PUBLIC_SUPABASE_URL;
const PUB = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const REF = new URL(SUPA).hostname.split(".")[0];
const BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";
const svcKey = JSON.parse(
  execFileSync(BIN, ["projects", "api-keys", "--project-ref", REF, "-o", "json"], {
    cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32",
  }),
).find((k) => k.name === "service_role").api_key;

let pass = 0, fail = 0;
const failures = [];
const check = (n, c, x = "") => {
  if (c) { pass++; console.log(`  PASS ${n}`); }
  else { fail++; failures.push(n); console.log(`  FAIL ${n} ${x}`); }
};
const section = async (n, fn) => { console.log(`\n== ${n}`); try { await fn(); } catch (e) { fail++; failures.push(`${n} (threw)`); console.log(`  THREW ${e.message}`); } };

const H_SVC = { apikey: svcKey, Authorization: `Bearer ${svcKey}`, "Content-Type": "application/json" };
const rpcUser = (fn, args, jwt) =>
  fetch(`${SUPA}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: PUB, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
const restUser = (pathQ, jwt) =>
  fetch(`${SUPA}/rest/v1/${pathQ}`, { headers: { apikey: PUB, Authorization: `Bearer ${jwt}` } })
    .then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
const ingestRaw = (key, body, extraHeaders = {}) =>
  fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...extraHeaders },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

// --- SDK consumer (packed tarball installed in a scratch dir) ---------------
const consumerDir = process.env.SDK_CONSUMER_DIR;
if (!consumerDir) {
  console.error("Set SDK_CONSUMER_DIR to a dir with @cautio/sdk installed from the packed tarball.");
  process.exit(2);
}
const sdkIngest = (apiKey, event) =>
  execFileSync("node", ["--input-type=module", "-e", `
    import { Cautio } from "@cautio/sdk";
    const c = new Cautio({ apiKey: process.env.E2E_KEY, baseUrl: process.env.E2E_BASE });
    const r = await c.ingest(${JSON.stringify(event)});
    console.log(JSON.stringify(r));
  `], {
    cwd: consumerDir, encoding: "utf8", shell: false,
    env: { ...process.env, E2E_KEY: apiKey, E2E_BASE: BASE },
  }).trim();

// --- account + project -------------------------------------------------------
const ts = Date.now();
const email = `phase11-${ts}@example.invalid`;
const password = "Phase11!Passw0rd";
const user = await (await fetch(`${SUPA}/auth/v1/admin/users`, {
  method: "POST", headers: H_SVC,
  body: JSON.stringify({ email, password, email_confirm: true }),
})).json();
check("test account created", !!user.id, JSON.stringify(user).slice(0, 120));
const userId = user.id;

const jwt = (await (await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: { apikey: PUB, "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
})).json()).access_token;
check("signed in", !!jwt);

await section("org + project", async () => {
  const r = await rpcUser("create_project", { p_name: "Phase11 Journey", p_environment: "development" }, jwt);
  check("create_project", r.status === 200 && typeof r.data === "string", JSON.stringify(r.data).slice(0, 120));
  globalThis.__projectId = r.data;
});
const projectId = globalThis.__projectId;

// --- API key ------------------------------------------------------------------
let apiKeySecret;
await section("api key", async () => {
  const r = await rpcUser("create_api_key", { p_project_id: projectId, p_name: "journey", p_scopes: ["ingest"] }, jwt);
  check("create_api_key", r.status === 200 && r.data?.secret?.startsWith("cau_"), JSON.stringify(r.data).slice(0, 120));
  apiKeySecret = r.data.secret;
});

// --- negative ingest cases ----------------------------------------------------
await section("negative ingest", async () => {
  check("no key -> 401", (await ingestRaw("", { type: "t", severity: "info" })).status === 401);
  check("bad key -> 401", (await ingestRaw("cau_" + "x".repeat(43), { type: "t", severity: "info" })).status === 401);
  check("malformed json -> 400", (await ingestRaw(apiKeySecret, "{not json")).status === 400);
  check("invalid payload -> 400", (await ingestRaw(apiKeySecret, { type: "", severity: "info" })).status === 400);
  check("bad severity -> 400", (await ingestRaw(apiKeySecret, { type: "t", severity: "fatal" })).status === 400);
});

// --- SDK ingest (signed) --------------------------------------------------------
await section("sdk ingest", async () => {
  const out = sdkIngest(apiKeySecret, {
    type: "auth.login_success", severity: "info",
    payload: { user: "demo" }, source: { provider: "phase11-example" },
    dedupeKey: `p11-${ts}-ok`,
  });
  const r = JSON.parse(out);
  check("sdk ingest returns eventId", typeof r.eventId === "string" && r.eventId.length > 0, out);
  globalThis.__eventId = r.eventId;
});

await section("dashboard visibility", async () => {
  const r = await restUser(`security_events?project_id=eq.${projectId}&select=id,type,severity&order=created_at.desc&limit=5`, jwt);
  check("event visible via user JWT", r.status === 200 && Array.isArray(r.data) && r.data.length >= 1, JSON.stringify(r.data).slice(0, 160));
});

// --- detection rule + trigger ---------------------------------------------------
let ruleId;
await section("detection rule", async () => {
  const r = await rpcUser("create_detection_rule", {
    p_project_id: projectId, p_name: "brute force", p_type: "event_threshold",
    p_config: { event_type: "auth.login_failed", window_minutes: 15, threshold: 3, severity: "warning" },
    p_enabled: true,
  }, jwt);
  check("create_detection_rule", r.status === 200 && typeof r.data === "string", JSON.stringify(r.data).slice(0, 160));
  ruleId = r.data;
});

// webhook BEFORE the alert so the same worker run delivers it
const hookUuid = "875c4a8f-199e-4f2b-ba38-a37b0895c8db";
const hookUrl = `https://webhook.site/${hookUuid}`;
await section("webhook + notification prefs", async () => {
  const w = await rpcUser("create_webhook", { p_project_id: projectId, p_url: hookUrl, p_events: ["alert.created"] }, jwt);
  check("create_webhook (public https)", w.status === 200, JSON.stringify(w.data).slice(0, 160));
  const p1 = await rpcUser("set_notification_preferences", { p_project_id: projectId, p_email_enabled: true, p_min_severity: "warning" }, jwt);
  check("set_notification_preferences", p1.status === 204 || p1.status === 200, String(p1.status));
  const p2 = await rpcUser("set_user_notification_pref", { p_project_id: projectId, p_email_enabled: false, p_min_severity: "critical" }, jwt);
  check("set_user_notification_pref", p2.status === 204 || p2.status === 200, String(p2.status));
});

await section("trigger rule + worker", async () => {
  for (let i = 0; i < 3; i++) {
    const out = sdkIngest(apiKeySecret, {
      type: "auth.login_failed", severity: "warning",
      payload: { user: "demo", reason: "bad_password", ip: `203.0.113.${i + 10}` },
      source: { provider: "phase11-example" }, dedupeKey: `p11-${ts}-fail-${i}`,
    });
    check(`failed login ${i + 1} ingested`, JSON.parse(out).eventId !== null, out);
  }
  // The worker run can take several seconds; retry transient socket resets.
  let w = null;
  for (let attempt = 0; attempt < 3 && !w; attempt++) {
    try {
      w = await fetch(`${BASE}/api/internal/worker`, { headers: { Authorization: `Bearer ${CRON}` } });
    } catch {
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  if (!w) throw new Error("worker fetch failed after 3 attempts");
  const stats = await w.json().catch(() => null);
  check("worker run 200", w.status === 200, JSON.stringify(stats).slice(0, 200));
  globalThis.__workerStats = stats;
});

await section("alert + webhook delivery", async () => {
  await new Promise((r) => setTimeout(r, 3000));
  const a = await restUser(`alerts?project_id=eq.${projectId}&select=id,severity,title,status&order=created_at.desc&limit=5`, jwt);
  check("alert generated", a.status === 200 && Array.isArray(a.data) && a.data.length >= 1, JSON.stringify(a.data).slice(0, 200));
  globalThis.__alertCount = a.data?.length ?? 0;

  // notification_deliveries via service role
  const d = await fetch(`${SUPA}/rest/v1/notification_deliveries?project_id=eq.${projectId}&select=channel,status,last_error&order=created_at.desc&limit=10`, { headers: H_SVC })
    .then((r) => r.json());
  const wh = (d ?? []).find((x) => x.channel === "webhook");
  check("webhook delivery row exists", !!wh, JSON.stringify(d).slice(0, 200));
  check("webhook delivered (sent)", wh?.status === "sent", JSON.stringify(wh));

  // verify on webhook.site
  const reqs = await fetch(`https://webhook.site/token/${hookUuid}/requests?sorting=newest`).then((r) => r.json()).catch(() => null);
  check("webhook.site received POST", (reqs?.data?.length ?? 0) >= 1, JSON.stringify(reqs).slice(0, 160));
});

// --- expired + revoked keys -----------------------------------------------------
await section("key expiry + revocation", async () => {
  const past = new Date(Date.now() - 60_000).toISOString();
  const ek = await rpcUser("create_api_key", { p_project_id: projectId, p_name: "expired", p_scopes: ["ingest"], p_expires_at: past }, jwt);
  check("create expired key", ek.status === 200 && !!ek.data?.secret, JSON.stringify(ek.data).slice(0, 120));
  if (ek.data?.secret) {
    const r = await ingestRaw(ek.data.secret, { type: "t", severity: "info" });
    check("expired key -> 401", r.status === 401, String(r.status));
  }
  // revoke needs key id — look it up
  const keys = await restUser(`api_keys?project_id=eq.${projectId}&name=eq.journey&select=id`, jwt);
  const keyId = keys.data?.[0]?.id;
  check("key id found", !!keyId);
  const rv = await rpcUser("revoke_api_key", { p_key_id: keyId }, jwt);
  check("revoke_api_key", rv.status === 204 || rv.status === 200, String(rv.status));
  const r2 = await ingestRaw(apiKeySecret, { type: "t", severity: "info" });
  check("revoked key -> 401", r2.status === 401, String(r2.status));
});

// --- cross-tenant ----------------------------------------------------------------
await section("cross-tenant isolation", async () => {
  const e2 = `phase11b-${ts}@example.invalid`;
  const u2 = await (await fetch(`${SUPA}/auth/v1/admin/users`, {
    method: "POST", headers: H_SVC, body: JSON.stringify({ email: e2, password, email_confirm: true }),
  })).json();
  const j2 = (await (await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: PUB, "Content-Type": "application/json" },
    body: JSON.stringify({ email: e2, password }),
  })).json()).access_token;
  const ev = await restUser(`security_events?project_id=eq.${projectId}&select=id`, j2);
  check("other user sees zero events", ev.status === 200 && Array.isArray(ev.data) && ev.data.length === 0, JSON.stringify(ev.data).slice(0, 120));
  const pj = await restUser(`projects?id=eq.${projectId}&select=id`, j2);
  check("other user cannot read project", pj.status === 200 && Array.isArray(pj.data) && pj.data.length === 0, JSON.stringify(pj.data).slice(0, 120));
  await fetch(`${SUPA}/auth/v1/admin/users/${u2.id}`, { method: "DELETE", headers: H_SVC });
});

console.log(`\n===== JOURNEY RESULT: ${pass} passed, ${fail} failed =====`);
if (failures.length) console.log("Failures:\n - " + failures.join("\n - "));
process.exit(fail ? 1 : 0);
