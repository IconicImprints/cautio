// Pass 4 C verification: create a key through the real UI, assert the
// one-time panel shows the secret + test-it commands + live watcher,
// extract the key from the curl command, send an event with it, and
// confirm the watcher flips to "First event received". Cleans up.
// Run: node scripts/check-keys-panel.mjs  (expects `next start` on :3000)
import { chromium } from "playwright";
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
const SPAWN = { cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32" };
const keys = JSON.parse(
  execFileSync(BIN, ["projects", "api-keys", "--project-ref", REF, "-o", "json"], SPAWN),
);
const SVC = keys.find((k) => k.name === "service_role").api_key;
const H_SVC = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };
const H_PUB = { apikey: PUB, "Content-Type": "application/json" };

let pass = 0, fail = 0;
const check = (n, c, x = "") => {
  if (c) { pass++; console.log(`  PASS ${n}`); }
  else { fail++; console.log(`  FAIL ${n} ${x}`); }
};

const rand = () => Math.random().toString(36).slice(2, 10);
const PW = "keys-panel-password1";
const userIds = [];
const orgIds = [];

async function adminCreateUser(email, password) {
  const r = await fetch(`${SUPA}/auth/v1/admin/users`, {
    method: "POST", headers: H_SVC,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`createUser ${r.status} ${d.msg ?? ""}`);
  return d;
}
async function adminDeleteUser(id) {
  await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: H_SVC });
}
async function signInApi(email, password) {
  const r = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: H_PUB,
    body: JSON.stringify({ email, password }),
  });
  return (await r.json()).access_token ?? null;
}
async function rpcAs(jwt, fn, args) {
  const r = await fetch(`${SUPA}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: PUB, Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}

const PANEL = "This secret is shown once";

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
try {
  const email = `e2e+keys-${rand()}@example.invalid`;
  const u = await adminCreateUser(email, PW);
  userIds.push(u.id);
  const jwt = await signInApi(email, PW);
  const projectId = await rpcAs(jwt, "create_project", {
    p_name: `Keys ${rand()}`, p_environment: "development",
  }).then((r) => r.data);
  const orgs = await fetch(`${SUPA}/rest/v1/organizations?select=id`, {
    headers: { apikey: PUB, Authorization: `Bearer ${jwt}` },
  }).then((r) => r.json());
  orgIds.push(...orgs.map((o) => o.id));

  const page = await (await browser.newContext()).newPage();
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PW);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/app\/[0-9a-f-]{36}/, { timeout: 30000 });
  await page.goto(`${BASE}/app/${projectId}/keys`, { waitUntil: "networkidle" });

  // Fill the form: name + expiry select (90 days), submit.
  await page.fill('input[name="name"]', "panel-test");
  await page.selectOption('select[name="expires_in"]', "90d");
  await page.click('button:has-text("Generate key")');

  // One-time panel appears (panel-specific copy, not the page description).
  await page.waitForSelector(`text=${PANEL}`, { timeout: 20000 });
  check("one-time panel appears", true);
  const panel = page.locator("section", { hasText: PANEL });
  const panelText = await panel.textContent();
  check("warning copy present", panelText.includes("shown once"));
  check("curl test command present", panelText.includes("curl -X POST"));
  check("PowerShell test command present", panelText.includes("Invoke-RestMethod"));
  check("live watcher waiting",
    await page.locator("text=Waiting for your first event").count() > 0);

  // Extract the secret from the curl command and send a real event.
  const curlText = await page.locator("pre", { hasText: "curl -X POST" }).first().textContent();
  const secret = curlText.match(/Bearer (cau_[A-Za-z0-9_-]+)/)?.[1];
  check("secret extractable from panel", !!secret);
  if (secret) {
    const r = await fetch(`${BASE}/v1/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ type: "auth.login_failed", severity: "warning", payload: { user_id: "panel_user" } }),
    });
    check("event accepted with panel key", r.status === 202 || r.status === 200, `got ${r.status}`);
    // Watcher polls every 4s — wait up to ~20s for the flip.
    await page.waitForSelector("text=First event received", { timeout: 25000 });
    check("watcher flips to first event received", true);
  }

  // Done closes the panel (reload) — the create form returns.
  await page.click('button:has-text("Done")');
  await page.waitForSelector('input[name="name"]', { timeout: 15000 });
  await page.waitForTimeout(500);
  check("panel closed after Done",
    (await page.locator(`text=${PANEL}`).count()) === 0);
  const keysBody = await page.textContent("body");
  check("expiry column shows a date", /Expires[\s\S]*\d{4}/.test(keysBody));
} catch (e) {
  fail++;
  console.log(`  THREW ${e.message}`);
} finally {
  try {
    for (const id of userIds) await adminDeleteUser(id);
    for (const id of orgIds) {
      await fetch(`${SUPA}/rest/v1/organizations?id=eq.${id}`, {
        method: "DELETE", headers: H_SVC,
      });
    }
  } catch { /* ignore */ }
  await browser.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
