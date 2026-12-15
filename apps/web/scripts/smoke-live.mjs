// Live smoke test against the PRODUCTION deployment with a throwaway
// account. Exercises the whole journey end to end:
//   signup (no email verification) -> create project -> create key ->
//   send 5 login_failed events -> alert appears with NO manual worker ->
//   ban via the dashboard RPC path -> status endpoint says banned ->
//   unban -> delete account -> nothing left behind.
// Prints PASS/FAIL per step with timings. Never prints secrets.
//
// Run: npm run smoke:live            (targets https://cautio-web.vercel.app)
//      BASE_URL=http://localhost:3000 npm run smoke:live
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.env.BASE_URL ?? "https://cautio-web.vercel.app";

const env = {};
for (const line of readFileSync(path.join(webRoot, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const SUPA = env.NEXT_PUBLIC_SUPABASE_URL;
const PUB = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const REF = new URL(SUPA).hostname.split(".")[0];

const BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";
const SPAWN = { cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32" };
const keys = JSON.parse(
  execFileSync(BIN, ["projects", "api-keys", "--project-ref", REF, "-o", "json"], SPAWN),
);
const SVC = keys.find((k) => k.name === "service_role").api_key;
const H_SVC = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };
const H_PUB = { apikey: PUB, "Content-Type": "application/json" };

let pass = 0, fail = 0;
const t0 = Date.now();
function step(name, ok, extra = "") {
  const s = ((Date.now() - t0) / 1000).toFixed(1);
  if (ok) { pass++; console.log(`  PASS ${name} (${s}s)`); }
  else { fail++; console.log(`  FAIL ${name} ${extra} (${s}s)`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rest(pathQuery, { method = "GET", jwt, body, prefer } = {}) {
  const res = await fetch(`${SUPA}/rest/v1/${pathQuery}`, {
    method,
    headers: {
      apikey: PUB,
      Authorization: `Bearer ${jwt ?? PUB}`,
      "Content-Type": "application/json",
      ...(prefer ? { Prefer: prefer } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
async function rpc(fn, args, jwt) {
  const res = await fetch(`${SUPA}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: PUB, Authorization: `Bearer ${jwt ?? PUB}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

const email = `smoke+${Date.now().toString(36)}@example.invalid`;
const password = `smoke-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
const externalId = `smoke_user_${Date.now().toString(36)}`;
let userId = null, jwt = null, orgId = null, projectId = null, apiKey = null, apiSecret = null;

try {
  // 1. Signup (email verification is off -> session immediately).
  const su = await fetch(`${SUPA}/auth/v1/signup`, {
    method: "POST",
    headers: H_PUB,
    body: JSON.stringify({ email, password }),
  });
  const suData = await su.json();
  userId = suData.user?.id ?? suData.id;
  jwt = suData.access_token;
  step("signup returns session (no email verification)", su.ok && !!jwt && !!userId,
    su.ok ? "" : `${su.status} ${JSON.stringify(suData).slice(0, 160)}`);
  if (!jwt) throw new Error("no session after signup");

  // 2. Create project (also creates the workspace org).
  const cp = await rpc("create_project", { p_name: "Smoke", p_environment: "development" }, jwt);
  projectId = cp.data;
  const orgs = await rest("organizations?select=id", { jwt });
  orgId = orgs.data?.[0]?.id ?? null;
  step("project created via RPC", cp.status === 200 && !!projectId, `status=${cp.status}`);

  // The new project must already contain the default detection rule.
  const rules = await rest(`detection_rules?project_id=eq.${projectId}&select=name,type,config`, { jwt });
  const def = (rules.data ?? []).find((r) => r.name === "Repeated failed logins, 5 in 10 minutes");
  step("default rule seeded by create_project", !!def && def.config?.group_by === "payload.ip",
    JSON.stringify(rules.data ?? []).slice(0, 200));

  // 3. Create API key.
  const ck = await rpc("create_api_key", {
    p_project_id: projectId, p_name: "smoke", p_scopes: ["ingest"],
  }, jwt);
  apiKey = ck.data;
  apiSecret = apiKey?.secret;
  step("API key created", ck.status === 200 && !!apiSecret, `status=${ck.status}`);
  if (!apiSecret) throw new Error("no api key secret");

  // 4. Send 5 auth.login_failed events sharing payload.ip through the
  //    real endpoint. Inline processing should raise an alert on its own.
  const ip = "198.51.100.77";
  let ingestOk = 0;
  for (let i = 0; i < 5; i++) {
    const r = await fetch(`${BASE}/v1/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiSecret}` },
      body: JSON.stringify({
        type: "auth.login_failed",
        severity: "warning",
        payload: { user_id: externalId, ip, attempt: i },
      }),
    });
    if (r.status === 202 || r.status === 200) ingestOk++;
  }
  step("5 events accepted by /v1/events", ingestOk === 5, `got ${ingestOk}`);

  // 5. Wait for the alert — no manual worker run.
  const alertDeadline = Date.now() + 90_000;
  let alert = null;
  while (Date.now() < alertDeadline) {
    const a = await rest(`alerts?project_id=eq.${projectId}&select=id,title,status&order=created_at.desc&limit=5`, { jwt });
    alert = (a.data ?? [])[0] ?? null;
    if (alert) break;
    await sleep(3000);
  }
  step("alert appears with no manual worker", !!alert, alert ? alert.title : "none within 90s");

  // 6. Ban the user through the dashboard RPC path (user JWT, not service).
  const ban = await rpc("set_user_ban", {
    p_project_id: projectId,
    p_external_id: externalId,
    p_action: "ban",
    p_reason: "smoke test ban",
  }, jwt);
  step("set_user_ban (dashboard RPC path) succeeds", (ban.status === 200 || ban.status === 204), `status=${ban.status} ${JSON.stringify(ban.data).slice(0, 120)}`);

  // 7. Status endpoint says banned.
  const st = await fetch(`${BASE}/v1/users/${encodeURIComponent(externalId)}/status`, {
    headers: { Authorization: `Bearer ${apiSecret}` },
  });
  const stBody = await st.json().catch(() => ({}));
  step("GET /v1/users/{id}/status says banned", st.status === 200 && stBody.status === "banned",
    `status=${st.status} body=${JSON.stringify(stBody).slice(0, 160)}`);

  // 8. Unban.
  const unban = await rpc("set_user_ban", {
    p_project_id: projectId,
    p_external_id: externalId,
    p_action: "unban",
  }, jwt);
  step("unban succeeds", unban.status === 200 || unban.status === 204, `status=${unban.status}`);
  const st2 = await fetch(`${BASE}/v1/users/${encodeURIComponent(externalId)}/status`, {
    headers: { Authorization: `Bearer ${apiSecret}` },
  });
  const st2Body = await st2.json().catch(() => ({}));
  step("status endpoint says active after unban", st2.status === 200 && st2Body.status === "active",
    `body=${JSON.stringify(st2Body).slice(0, 160)}`);

  // 9. Delete the account.
  const del = await rpc("delete_my_account", {}, jwt);
  step("delete_my_account succeeds", (del.status === 200 || del.status === 204), `status=${del.status} ${JSON.stringify(del.data).slice(0, 120)}`);

  // 10. Nothing left behind: auth user gone, org gone, no orphan orgs.
  await sleep(1500);
  const adminGet = await fetch(`${SUPA}/auth/v1/admin/users/${userId}`, { headers: H_SVC });
  const userGone = adminGet.status === 404 || adminGet.status === 400;
  step("auth user deleted", userGone, `admin GET status=${adminGet.status}`);
  if (orgId) {
    const orgCheck = await fetch(`${SUPA}/rest/v1/organizations?id=eq.${orgId}&select=id`, { headers: H_SVC });
    const orgRows = await orgCheck.json();
    step("organization deleted", Array.isArray(orgRows) && orgRows.length === 0,
      `rows=${JSON.stringify(orgRows).slice(0, 120)}`);
  }
} catch (e) {
  fail++;
  console.log(`  FAIL threw: ${e.message}`);
} finally {
  // Best-effort cleanup if the flow failed mid-way: remove org + user.
  try {
    if (orgId) {
      await fetch(`${SUPA}/rest/v1/organizations?id=eq.${orgId}`, { method: "DELETE", headers: H_SVC });
    }
    if (userId) {
      await fetch(`${SUPA}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: H_SVC });
    }
  } catch { /* ignore */ }
}

console.log(`\n${pass} passed, ${fail} failed — ${((Date.now() - t0) / 1000).toFixed(1)}s total`);
process.exit(fail ? 1 : 0);
