// Pass 4 F: accessibility + screenshot sweep of every app page.
// Throwaway account -> login -> project -> visit each page at 360 and
// 1280 -> axe (0 serious/critical) + no horizontal overflow + keyboard
// spot-check. Screenshots to .screenshots/pass4. Cleans up after itself.
// Run: node scripts/app-audit.mjs   (expects `next start` on :3000 or BASE_URL)
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = path.join(webRoot, ".screenshots", "pass4");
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

const rand = () => Math.random().toString(36).slice(2, 10);
const PW = "app-audit-password1";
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

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });

// Pages to audit: label -> path suffix under /app/{projectId} (or absolute).
const PAGES = [
  ["overview", ""],
  ["events", "/events"],
  ["users", "/users"],
  ["alerts", "/alerts"],
  ["rules", "/rules"],
  ["keys", "/keys"],
  ["notifications", "/notifications"],
  ["audit", "/audit"],
  ["settings", "/settings"],
];

try {
  const email = `e2e+audit-${rand()}@example.invalid`;
  const u = await adminCreateUser(email, PW);
  userIds.push(u.id);
  const jwt = await signInApi(email, PW);
  const projectId = await rpcAs(jwt, "create_project", {
    p_name: `Audit ${rand()}`, p_environment: "development",
  }).then((r) => r.data);
  const orgs = await fetch(`${SUPA}/rest/v1/organizations?select=id`, {
    headers: { apikey: PUB, Authorization: `Bearer ${jwt}` },
  }).then((r) => r.json());
  orgIds.push(...orgs.map((o) => o.id));

  const ctx = await browser.newContext();
  const page = await ctx.newPage();

  // Login through the real form.
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PW);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/app\/[0-9a-f-]{36}/, { timeout: 30000 });

  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [label, suffix] of PAGES) {
      const url = `${BASE}/app/${projectId}${suffix}`;
      await page.goto(url, { waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      const name = `${label}-${width}`;
      await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
      const res = await new AxeBuilder({ page }).analyze();
      const bad = res.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      check(`axe ${name}: 0 serious/critical`, bad.length === 0,
        bad.map((v) => `${v.id}(${v.impact})`).join(","));
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      check(`no h-overflow ${name}`, overflow <= 1, `overflow=${overflow}px`);
    }
    // Account page (outside /app).
    await page.goto(`${BASE}/account`, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `account-${width}.png`), fullPage: true });
    const res = await new AxeBuilder({ page }).analyze();
    const bad = res.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    check(`axe account-${width}: 0 serious/critical`, bad.length === 0,
      bad.map((v) => `${v.id}(${v.impact})`).join(","));
  }

  // Keyboard walkthrough on the overview: Tab should move focus through
  // interactive elements; Enter on a nav link navigates.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${BASE}/app/${projectId}`, { waitUntil: "networkidle" });
  const focused = [];
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press("Tab");
    const el = await page.evaluate(() => {
      const a = document.activeElement;
      return a ? `${a.tagName.toLowerCase()}${a.getAttribute("href") ? `[${a.getAttribute("href")}]` : ""}` : "none";
    });
    focused.push(el);
  }
  check("keyboard Tab moves focus through interactive elements",
    new Set(focused).size > 3, focused.join(" -> "));

  await ctx.close();
} catch (e) {
  fail++;
  failures.push("threw");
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
if (failures.length) console.log("failures:", failures.join(" | "));
process.exit(fail ? 1 : 0);
