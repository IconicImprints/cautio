// Pass 3 E2E: synced users + moderation ban flow — real Supabase dev project.
// Run: node scripts/e2e-users.mjs  (expects `next start` on :3000)
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = path.join(webRoot, ".screenshots", "pass3");
mkdirSync(SHOTS, { recursive: true });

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
const failures = [];
function check(name, cond, extra = "") {
  if (cond) { pass++; console.log(`  PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`  FAIL ${name} ${extra}`); }
}
async function section(name, fn) {
  console.log(`\n== ${name}`);
  try { await fn(); } catch (e) { fail++; failures.push(`${name} (threw)`); console.log(`  THREW ${e.message}`); }
}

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
function dbQuery(sql) {
  const f = path.join(tmpdir(), `e2e-users-${Date.now()}.sql`);
  writeFileSync(f, sql);
  execFileSync(BIN, ["db", "query", "--linked", "--output-format", "json", "-f", f], SPAWN);
}
async function statusApi(key, externalId) {
  // One retry: a synchronous supabase-CLI call can reset keep-alive sockets.
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(`${BASE}/v1/users/${encodeURIComponent(externalId)}/status`, {
        headers: { Authorization: `Bearer ${key}` },
      });
      return { status: r.status, body: await r.json().catch(() => null) };
    } catch (e) {
      if (i === 1) throw e;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

const rand = () => Math.random().toString(36).slice(2, 10);
const PW = "e2e-users-password1";
const userIds = [];
const orgIds = [];

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
async function shot(page, name, width) {
  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`), fullPage: true });
}
async function axe(page, label) {
  const res = await new AxeBuilder({ page }).analyze();
  const bad = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  check(`axe ${label}: 0 serious/critical`, bad.length === 0,
    bad.map((v) => `${v.id}(${v.impact})`).join(","));
}

try {
  const email = `e2e+users-${rand()}@example.invalid`;
  const extId = `e2e-user-${rand()}`;
  const u = await adminCreateUser(email, PW);
  userIds.push(u.id);

  const page = await (await browser.newContext()).newPage();

  // ---- signup-free login -> onboarding -> project -------------------------
  await section("login + onboarding", async () => {
    await page.goto(`${BASE}/login`);
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', PW);
    await page.click('button[type="submit"]');
    // /app briefly appears before its server redirect to /onboarding —
    // wait for the settled destination instead.
    await page.waitForURL(/\/(onboarding|app\/[0-9a-f-]{36})/, { timeout: 20000 });
    if (page.url().includes("/onboarding")) {
      await page.fill('input[name="name"]', `E2E Users ${rand()}`);
      await page.click('button:has-text("Create project")');
      await page.waitForURL(/\/app\/[0-9a-f-]{36}/, { timeout: 20000 });
    }
    const m = page.url().match(/\/app\/([0-9a-f-]{36})/);
    check("project created", !!m);
    globalThis.__projectId = m[1];
  });
  const projectId = globalThis.__projectId;

  // Org id for cleanup (via user JWT -> organizations).
  const jwt = await signInApi(email, PW);
  const orgs = await fetch(`${SUPA}/rest/v1/organizations?select=id`, {
    headers: { apikey: PUB, Authorization: `Bearer ${jwt}` },
  }).then((r) => r.json());
  orgIds.push(...orgs.map((o) => o.id));

  // ---- API key + events -----------------------------------------------------
  await section("api key + ingest events", async () => {
    const keyRes = await rpcAs(jwt, "create_api_key", {
      p_project_id: projectId, p_name: "e2e", p_scopes: ["ingest"],
    });
    const key = keyRes.data;
    check("key created", !!key?.secret);
    globalThis.__key = key.secret;

    for (let i = 0; i < 3; i++) {
      const r = await fetch(`${BASE}/v1/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key.secret}` },
        body: JSON.stringify({
          type: "auth.login_failed",
          severity: "warning",
          payload: { user_id: extId, email, attempt: i },
        }),
      });
      check(`event ${i} accepted`, r.status === 202, `got ${r.status}`);
    }
  });
  const apiKey = globalThis.__key;

  // ---- Users list -----------------------------------------------------------
  await section("users list shows synced user", async () => {
    await page.goto(`${BASE}/app/${projectId}/users`);
    await page.waitForSelector(`text=${extId}`, { timeout: 20000 });
    check("user row visible", await page.locator(`text=${extId}`).count() > 0);
    check("status Active badge", await page.locator("text=Active").count() > 0);
    await shot(page, "users-list", 1280);
    await shot(page, "users-list", 360);
    await axe(page, "users list");
  });

  // ---- Profile + ban ---------------------------------------------------------
  await section("ban flow via UI", async () => {
    await page.goto(`${BASE}/app/${projectId}/users`);
    await page.click(`text=${extId}`);
    await page.waitForURL(`**/users/**`, { timeout: 15000 });
    await page.waitForSelector("text=Banned", { timeout: 100 }).catch(() => {});
    check("profile loaded", page.url().includes("/users/"));

    // Enforcement banner present.
    check(
      "enforcement banner",
      (await page.locator("text=/Cautio records this ban/").count()) > 0 ||
        (await page.locator("text=/cannot block|enforces/").count()) > 0,
    );

    // Open ban dialog via the Ban button (exact — "Temporary ban" also matches).
    const banBtn = page.getByRole("button", { name: "Ban", exact: true });
    await banBtn.click();
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor({ timeout: 5000 });
    check("ban dialog opens", await dialog.count() > 0);

    // Keyboard walkthrough: Tab moves focus, Esc closes.
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    check("Esc closes dialog", (await page.locator("dialog[open]").count()) === 0);

    // Reopen, fill reason, submit (permanent ban — no duration select).
    await banBtn.click();
    await page.locator("dialog[open]").waitFor({ timeout: 5000 });
    await page.locator("#ban-reason").fill("e2e ban reason");
    await page.locator('dialog[open] button', { hasText: "Ban user" }).click();

    // Poll the status endpoint until the ban lands.
    let st;
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(700);
      st = await statusApi(apiKey, extId);
      if (st.body?.status === "banned") break;
    }
    check("status endpoint says banned", st.body?.status === "banned", JSON.stringify(st.body));
    check("ban reason propagated", st.body?.reason === "e2e ban reason");

    await shot(page, "user-profile-banned", 1280);
    await shot(page, "user-profile-banned", 360);
    await axe(page, "user profile");
  });

  // ---- Unban ---------------------------------------------------------------
  await section("unban restores active", async () => {
    await page.reload();
    await page.waitForTimeout(800);
    const unbanBtn = page.getByRole("button", { name: "Unban", exact: true });
    check("unban button visible", await unbanBtn.count() > 0);
    await unbanBtn.click();
    // ConfirmDialog appears; confirm it.
    const confirm = page.locator('dialog[open] button', { hasText: "Unban" });
    await confirm.waitFor({ timeout: 5000 });
    await confirm.click();

    let st;
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(700);
      st = await statusApi(apiKey, extId);
      if (st.body?.status === "active") break;
    }
    check("status endpoint says active", st.body?.status === "active", JSON.stringify(st.body));
  });

  // ---- Temp ban expiry ------------------------------------------------------
  await section("temp ban expires", async () => {
    // Temp-ban via RPC (1h), then force expiry in DB.
    await rpcAs(jwt, "set_user_ban", {
      p_project_id: projectId,
      p_external_id: extId,
      p_action: "temp_ban",
      p_reason: "temp e2e",
      p_expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    let st = await statusApi(apiKey, extId);
    check("temp ban reads banned", st.body?.status === "banned");

    dbQuery(
      `update public.app_users set banned_until = now() - interval '1 minute'
       where project_id = '${projectId}' and external_id = '${extId}'`,
    );
    st = await statusApi(apiKey, extId);
    check("expired temp ban reads active", st.body?.status === "active", JSON.stringify(st.body));
  });

  // ---- Audit log -------------------------------------------------------------
  await section("audit log page", async () => {
    await page.goto(`${BASE}/app/${projectId}/audit`);
    await page.waitForTimeout(1200);
    check("audit entries visible", (await page.locator("text=/user\\.(banned|temp_banned|unbanned|noted)/").count()) > 0
      || (await page.locator("text=/ban/i").count()) > 0);
    await shot(page, "audit-log", 1280);
    await axe(page, "audit log");
  });

  console.log(`\n${pass} passed, ${fail} failed`);
  if (failures.length) console.log("failures:", failures.join(" | "));
} finally {
  await browser.close();
  for (const id of userIds) await adminDeleteUser(id).catch(() => {});
  if (orgIds.length) {
    const ids = orgIds.map((id) => `'${id}'`).join(",");
    try { dbQuery(`delete from public.organizations where id in (${ids})`); } catch {}
  }
}
process.exit(fail ? 1 : 0);
