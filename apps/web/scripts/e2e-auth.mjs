// Phase 3 E2E: auth, onboarding, tenancy — real Supabase dev project.
// Run: node scripts/e2e-auth.mjs  (expects `next start` on :3000)
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = path.join(webRoot, ".screenshots", "phase3");
mkdirSync(SHOTS, { recursive: true });

// --- env -------------------------------------------------------------------
const env = {};
for (const line of readFileSync(path.join(webRoot, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].trim();
}
const SUPA = env.NEXT_PUBLIC_SUPABASE_URL;
const PUB = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const REF = new URL(SUPA).hostname.split(".")[0];

const BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";
const keys = JSON.parse(
  execFileSync(BIN, ["projects", "api-keys", "--project-ref", REF, "-o", "json"], {
    cwd: repoRoot, encoding: "utf8", shell: process.platform === "win32",
  }),
);
const SVC = keys.find((k) => k.name === "service_role").api_key;
const H_SVC = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };
const H_PUB = { apikey: PUB, "Content-Type": "application/json" };

// --- tiny test framework ----------------------------------------------------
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

// --- supabase helpers --------------------------------------------------------
async function adminCreateUser(email, password, confirm = true) {
  const r = await fetch(`${SUPA}/auth/v1/admin/users`, {
    method: "POST", headers: H_SVC,
    body: JSON.stringify({ email, password, email_confirm: confirm }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(`createUser ${r.status} ${d.msg ?? ""}`);
  return d;
}
async function adminDeleteUser(id) {
  await fetch(`${SUPA}/auth/v1/admin/users/${id}`, { method: "DELETE", headers: H_SVC });
}
async function adminGenerateLink(type, email) {
  const r = await fetch(`${SUPA}/auth/v1/admin/generate_link`, {
    method: "POST", headers: H_SVC,
    body: JSON.stringify({ type, email }),
  });
  const d = await r.json();
  return d.hashed_token ?? d.properties?.hashed_token;
}
async function signInApi(email, password) {
  const r = await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: H_PUB,
    body: JSON.stringify({ email, password }),
  });
  const d = await r.json();
  return d.access_token ?? null;
}
async function restCount(jwt, table, filter = "") {
  const r = await fetch(`${SUPA}/rest/v1/${table}?select=id${filter}`, {
    headers: { apikey: PUB, Authorization: `Bearer ${jwt}` },
  });
  const d = await r.json();
  return Array.isArray(d) ? d.length : -1;
}
const rand = () => Math.random().toString(36).slice(2, 10);
const PW = "e2e-test-password1";
const userIds = [];
async function makeUser(prefix, confirm = true) {
  const email = `e2e+${prefix}-${rand()}@example.invalid`;
  const u = await adminCreateUser(email, PW, confirm);
  userIds.push(u.id);
  return { id: u.id, email, password: PW };
}
async function cleanup() {
  for (const id of userIds) await adminDeleteUser(id).catch(() => {});
}

// --- browser helpers ---------------------------------------------------------
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
async function newPage(opts = {}) {
  if (process.env.VERCEL_BYPASS) {
    opts.extraHTTPHeaders = { ...opts.extraHTTPHeaders, "x-vercel-protection-bypass": process.env.VERCEL_BYPASS };
  }
  const ctx = await browser.newContext(opts);
  return { ctx, page: await ctx.newPage() };
}
async function shot(page, name) {
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}
async function axe(page, label) {
  const res = await new AxeBuilder({ page }).analyze();
  const bad = res.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  check(`axe ${label}: 0 serious/critical`, bad.length === 0,
    bad.map((v) => `${v.id}(${v.impact})`).join(","));
}
async function uiSignup(page, email, password = PW) {
  await page.goto(`${BASE}/signup`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.fill('input[name="confirmPassword"]', password);
  await page.click('button[type="submit"]');
  // Email confirmations are disabled: a fresh signup returns a session and
  // lands on /onboarding. /verify-email remains only as the dormant fallback.
  await page.waitForURL(/\/(onboarding|verify-email)/, { timeout: 15000 });
}
async function uiLogin(page, email, password = PW) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
}
async function confirmViaApi(page, type, email) {
  const th = await adminGenerateLink(type, email);
  if (!th) throw new Error(`no token for ${type}`);
  return `${BASE}/auth/confirm?token_hash=${encodeURIComponent(th)}&type=${type}`;
}

try {
  // ============================ HAPPY PATH ==================================
  await section("happy path: signup -> onboard -> project", async () => {
    // Fresh email through the real UI — no pre-created user, no verification
    // (email confirmations are disabled; /verify-email + /auth/confirm stay
    // dormant for re-enabling).
    const email = `e2e-happy-${rand()}@example.invalid`;
    const { ctx, page } = await newPage();

    await uiSignup(page, email);
    check("signup lands on /onboarding (confirmations disabled)", page.url().includes("/onboarding"));
    await shot(page, "onboarding-after-signup");

    // Onboarding validation: empty submit shows error
    await page.click('button:has-text("Create project")');
    await page.waitForSelector('div[role="alert"]:not([aria-live])', { timeout: 10000 });
    check("onboarding empty name shows error", true);

    await page.fill('input[name="name"]', "E2E Project");
    await page.selectOption('select[name="environment"]', "staging");
    await page.click('button:has-text("Create project")');
    await page.waitForURL(/\/app\/[0-9a-f-]{36}/, { timeout: 15000 });
    const projectUrl = page.url();
    const projectId = projectUrl.split("/app/")[1];
    check("onboarding -> /app/<uuid>", !!projectId);
    const content = await page.textContent("body");
    check("project name rendered", content?.includes("E2E Project"));
    check("environment badge rendered", /staging/i.test(content ?? ""));
    check(
      "honest status card",
      content?.includes("0 of 4 steps complete"),
    );
    check("no fake metrics", !/\d+ events|\d+ requests/i.test(content ?? ""));
    await shot(page, "project-1280");

    // Reload keeps session
    await page.reload();
    check("reload keeps session", page.url().includes("/app/"));

    // Sign out
    await page.click('button:has-text("Sign out")');
    await page.waitForURL("**/login**", { timeout: 15000 });
    await page.goto(`${BASE}/app`);
    await page.waitForURL(/\/login\?next=/, { timeout: 15000 });
    check("sign out -> /app redirects to /login?next=", page.url().includes("next="));

    globalThis.__happy = { projectId };
  });

  // ============================ LOGIN =======================================
  await section("login failure messages are identical", async () => {
    const known = await makeUser("known");
    const unknownEmail = `ghost-${rand()}@example.invalid`;

    const msgs = [];
    for (const [email, pw, label] of [
      [known.email, "wrong-password-1", "wrong password"],
      [unknownEmail, PW, "unknown email"],
    ]) {
      const { ctx, page } = await newPage();
      await uiLogin(page, email, pw);
      await page.waitForSelector('div[role="alert"]:not([aria-live])', { timeout: 15000 });
      const msg = await page.textContent('div[role="alert"]:not([aria-live])');
      msgs.push(msg);
      check(`${label}: generic message`, msg?.includes("Invalid email or password"), msg ?? "");
      await ctx.close();
    }
    check("all three failures identical", new Set(msgs).size === 1, JSON.stringify(msgs));

    // Correct login works
    const { ctx, page } = await newPage();
    await uiLogin(page, known.email);
    await page.waitForURL(/\/app|\/onboarding/, { timeout: 15000 });
    check("correct login reaches app/onboarding", /\/app|\/onboarding/.test(page.url()));
    await ctx.close();
  });

  // ============================ NEUTRAL SIGNUP ===============================
  await section("signup with existing email is neutral", async () => {
    const existing = await makeUser("exists");
    const { ctx, page } = await newPage();
    // With confirmations disabled Supabase reveals existing emails; the
    // action maps that to one neutral message and stays on /signup.
    await page.goto(`${BASE}/signup`);
    await page.fill('input[name="email"]', existing.email);
    await page.fill('input[name="password"]', PW);
    await page.fill('input[name="confirmPassword"]', PW);
    await page.click('button[type="submit"]');
    await page.waitForFunction(
      () => [...document.querySelectorAll('div[role="alert"]')].some((e) => e.textContent.trim().length > 0),
      { timeout: 15000 },
    );
    const msg = (await page.$$eval('div[role="alert"]', (els) => els.map((e) => e.textContent))).find((t) => t.trim());
    check("existing email -> neutral message", /couldn't create that account/i.test(msg ?? ""), msg ?? "");
    check("stays on /signup (no session leaked)", page.url().includes("/signup"));
    await ctx.close();
  });

  // ============================ FORGOT / RESET ==============================
  await section("forgot + reset password flow", async () => {
    const u = await makeUser("reset");
    const { ctx, page } = await newPage();

    // existing email
    await page.goto(`${BASE}/forgot-password`);
    await page.fill('input[name="email"]', u.email);
    await page.click('button[type="submit"]');
    await page.waitForSelector('div[role="status"], div[role="alert"]:not([aria-live])', { timeout: 15000 });
    const msgExisting = await page.textContent("main");
    check("forgot existing -> neutral message", msgExisting?.includes("If an account exists"), msgExisting?.slice(0, 150));

    // non-existing email — fresh page for identical DOM
    await page.goto(`${BASE}/forgot-password`);
    await page.fill('input[name="email"]', `ghost-${rand()}@example.invalid`);
    await page.click('button[type="submit"]');
    await page.waitForSelector('div[role="status"], div[role="alert"]:not([aria-live])', { timeout: 15000 });
    const msgGhost = await page.textContent("main");
    check("forgot unknown -> identical response", msgGhost === msgExisting, `${JSON.stringify(msgGhost?.slice(0, 120))} vs ${JSON.stringify(msgExisting?.slice(0, 120))}`);

    // reset flow
    const link = await confirmViaApi(page, "recovery", u.email);
    await page.goto(link);
    await page.waitForSelector('button:has-text("Confirm")', { timeout: 15000 });
    await page.click('button:has-text("Confirm")');
    await page.waitForURL("**/reset-password**", { timeout: 15000 });
    const newPw = "e2e-new-password-2";
    await page.fill('input[name="password"]', newPw);
    await page.fill('input[name="confirmPassword"]', newPw);
    await page.click('button:has-text("Update password")');
    await page.waitForURL(/\/app|\/onboarding/, { timeout: 15000 });
    check("reset -> lands in app", /\/app|\/onboarding/.test(page.url()));

    // second session in another context gets signed out by scope:'others'
    const { ctx: ctx2, page: page2 } = await newPage();
    await uiLogin(page2, u.email, newPw);
    await page2.waitForURL(/\/app|\/onboarding/, { timeout: 15000 });
    check("second session logs in", /\/app|\/onboarding/.test(page2.url()));
    // do another reset to trigger scope:'others'
    const link2 = await confirmViaApi(page, "recovery", u.email);
    await page.goto(link2);
    await page.click('button:has-text("Confirm")');
    await page.waitForURL("**/reset-password**", { timeout: 15000 });
    await page.fill('input[name="password"]', "e2e-third-password-3");
    await page.fill('input[name="confirmPassword"]', "e2e-third-password-3");
    await page.click('button:has-text("Update password")');
    await page.waitForURL(/\/app|\/onboarding/, { timeout: 15000 });
    await page2.goto(`${BASE}/app`);
    await page2.waitForURL(/\/login/, { timeout: 15000 });
    check("other session signed out after reset", page2.url().includes("/login"));
    await ctx2.close();

    // reusing the recovery link lands on /auth/error
    await page.goto(link2);
    await page.waitForSelector('button:has-text("Confirm")', { timeout: 15000 });
    await page.click('button:has-text("Confirm")');
    await page.waitForURL("**/auth/error**", { timeout: 15000 });
    check("reused recovery link -> /auth/error", page.url().includes("/auth/error"));
    await ctx.close();
  });

  // ============================ OPEN REDIRECT ================================
  await section("open redirect attempts end on /app", async () => {
    const u = await makeUser("redir");
    for (const next of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "%2f%2fevil.com", "/admin"]) {
      const { ctx, page } = await newPage();
      await page.goto(`${BASE}/login?next=${encodeURIComponent(next)}`);
      await page.fill('input[name="email"]', u.email);
      await page.fill('input[name="password"]', PW);
      await page.click('button[type="submit"]');
      await page.waitForURL(/\/(app|onboarding)/, { timeout: 15000 });
      check(`next=${next.slice(0, 30)} -> same origin`, page.url().startsWith(BASE), page.url());
      await ctx.close();
    }
  });

  // ============================ ROUTE PROTECTION =============================
  await section("route protection", async () => {
    const { ctx, page } = await newPage();
    for (const p of ["/app", "/onboarding", "/app/123e4567-e89b-42d3-a456-426614174000"]) {
      await page.goto(`${BASE}${p}`);
      await page.waitForURL(/\/login\?next=/, { timeout: 15000 });
      check(`unauth ${p} -> /login?next=`, page.url().includes("/login?next="), page.url());
    }
    await ctx.close();

    const u = await makeUser("prot");
    const { ctx: c2, page: p2 } = await newPage();
    await uiLogin(p2, u.email);
    await p2.waitForURL(/\/app|\/onboarding/, { timeout: 15000 });
    for (const p of ["/login", "/signup", "/forgot-password"]) {
      await p2.goto(`${BASE}${p}`);
      await p2.waitForURL(/\/app|\/onboarding/, { timeout: 15000 });
      check(`auth ${p} -> /app`, /\/app|\/onboarding/.test(p2.url()), p2.url());
    }
    await c2.close();
  });

  // ============================ TENANT ISOLATION =============================
  await section("tenant isolation in app", async () => {
    const a = globalThis.__happy;
    const b = await makeUser("tenantB");
    const { ctx, page } = await newPage();
    await uiLogin(page, b.email);
    await page.waitForURL(/\/app|\/onboarding/, { timeout: 15000 });
    // onboard B quickly
    if (page.url().includes("/onboarding")) {
      await page.fill('input[name="name"]', "B Project");
      await page.click('button:has-text("Create project")');
      await page.waitForURL(/\/app\/[0-9a-f-]{36}/, { timeout: 15000 });
    }
    const bProject = page.url();
    // A's project id -> same 404 as random uuid
    await page.goto(`${BASE}/app/${a.projectId}`);
    await page.waitForSelector("text=Project not found", { timeout: 15000 });
    // Compare visible text — raw HTML embeds per-request flight data.
    const notFoundA = await page.locator("body").innerText();
    await page.goto(`${BASE}/app/123e4567-e89b-42d3-a456-426614174000`);
    await page.waitForSelector("text=Project not found", { timeout: 15000 });
    const notFoundRand = await page.locator("body").innerText();
    check("cross-tenant and random uuid -> identical 404", notFoundA === notFoundRand, `${notFoundA.slice(0,80)} vs ${notFoundRand.slice(0,80)}`);
    check("own project still works", (await page.goto(bProject)).ok());
    await ctx.close();
  });

  // ============================ ONBOARDING RACES =============================
  await section("onboarding double-submit creates one project", async () => {
    const u = await makeUser("race");
    const jwt = await signInApi(u.email, PW);
    const { ctx, page } = await newPage();
    await uiLogin(page, u.email);
    await page.waitForURL("**/onboarding**", { timeout: 15000 });
    await page.fill('input[name="name"]', "Race Project");
    // double click fast
    const btn = page.locator('button:has-text("Create project")');
    await btn.click();
    await btn.click({ force: true }).catch(() => {});
    await page.waitForURL(/\/app\/[0-9a-f-]{36}/, { timeout: 15000 });
    const count = await restCount(jwt, "projects");
    check("exactly one project after double submit", count === 1, `count=${count}`);
    // refresh does not duplicate
    await page.reload();
    const count2 = await restCount(jwt, "projects");
    check("refresh does not duplicate", count2 === 1, `count=${count2}`);
    await ctx.close();
  });

  // ============================ JS DISABLED ==================================
  await section("forms work with JavaScript disabled", async () => {
    // Fresh email: the UI signup itself creates the account (no verification).
    const u = { email: `e2e-nojs-${rand()}@example.invalid` };
    const { ctx, page } = await newPage({ javaScriptEnabled: false });

    // signup (MPA form submit)
    await page.goto(`${BASE}/signup`);
    await page.fill('input[name="email"]', u.email);
    await page.fill('input[name="password"]', PW);
    await page.fill('input[name="confirmPassword"]', PW);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/(onboarding|verify-email)/, { timeout: 20000 });
    check("no-JS signup works", true);

    // The signup left a session; drop it so /login and /forgot-password
    // render their forms instead of redirecting to /app.
    await ctx.clearCookies();

    // login wrong creds -> generic message rendered server-side
    await page.goto(`${BASE}/login`);
    await page.fill('input[name="email"]', u.email);
    await page.fill('input[name="password"]', "wrong-pass-1");
    await page.click('button[type="submit"]');
    await page.waitForSelector('div[role="alert"]:not([aria-live])', { timeout: 20000 });
    check("no-JS login error shows", (await page.textContent('div[role="alert"]:not([aria-live])'))?.includes("Invalid email or password"));

    // forgot password
    await page.goto(`${BASE}/forgot-password`);
    await page.fill('input[name="email"]', u.email);
    await page.click('button[type="submit"]');
    await page.waitForSelector('div[role="status"], div[role="alert"]:not([aria-live])', { timeout: 20000 });
    check("no-JS forgot works", (await page.textContent("main"))?.includes("If an account exists"));
    await ctx.close();
  });

  // ============================ AXE ==========================================
  await section("axe on new pages", async () => {
    const u = await makeUser("axe");
    const jwt = await signInApi(u.email, PW);
    void jwt;
    // public pages
    for (const p of ["/signup", "/login", "/forgot-password", "/auth/error"]) {
      const { ctx, page } = await newPage();
      await page.goto(`${BASE}${p}`);
      await page.waitForLoadState("networkidle");
      await axe(page, p);
      await ctx.close();
    }
    // confirm page (invalid token still renders the error branch)
    {
      const { ctx, page } = await newPage();
      await page.goto(`${BASE}/auth/confirm?token_hash=abc&type=signup`);
      await page.waitForLoadState("networkidle");
      await axe(page, "/auth/confirm");
      await ctx.close();
    }
    // authed pages
    const { ctx, page } = await newPage();
    await uiLogin(page, u.email);
    await page.waitForURL(/\/app|\/onboarding/, { timeout: 15000 });
    if (page.url().includes("/onboarding")) {
      await page.fill('input[name="name"]', "Axe Project");
      await page.click('button:has-text("Create project")');
      await page.waitForURL(/\/app\/[0-9a-f-]{36}/, { timeout: 15000 });
    }
    for (const p of ["/onboarding", page.url().replace(BASE, "")]) {
      await page.goto(`${BASE}${p}`);
      await page.waitForLoadState("networkidle");
      await axe(page, p);
    }
    await ctx.close();
  });

  // ============================ KEYBOARD / FOCUS =============================
  await section("keyboard + error summary focus", async () => {
    const { ctx, page } = await newPage();
    await page.goto(`${BASE}/login`);
    // keyboard-only: tab to email, type, tab password, submit
    await page.keyboard.press("Tab");
    await page.keyboard.type("nobody@example.invalid");
    await page.keyboard.press("Tab");
    await page.keyboard.type("wrong-password-1");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.waitForSelector('div[role="alert"]:not([aria-live])', { timeout: 15000 });
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("role"));
    check("error summary receives focus", focused === "alert", `focused role=${focused}`);
    await ctx.close();
  });

  // ============================ HEADERS ======================================
  await section("security headers", async () => {
    const { ctx, page } = await newPage();
    const resp = await page.goto(`${BASE}/auth/confirm?token_hash=x&type=signup`);
    check("/auth/confirm Referrer-Policy no-referrer",
      resp?.headers()["referrer-policy"] === "no-referrer", resp?.headers()["referrer-policy"]);
    const resp2 = await page.goto(`${BASE}/login`);
    const h2 = resp2?.headers() ?? {};
    check("/login no-store", (h2["cache-control"] ?? "").includes("no-store"), h2["cache-control"]);
    check("/login noindex", h2["x-robots-tag"] === "noindex", h2["x-robots-tag"]);
    await ctx.close();
  });

  // ============================ 360px SCREENSHOTS =============================
  await section("360px screenshots", async () => {
    const { ctx, page } = await newPage({ viewport: { width: 360, height: 800 } });
    for (const [p, name] of [["/signup", "signup-360"], ["/login", "login-360"], ["/forgot-password", "forgot-360"]]) {
      await page.goto(`${BASE}${p}`);
      await shot(page, name);
    }
    await ctx.close();
  });
} finally {
  await browser.close();
  await cleanup();
}

console.log(`\n===== E2E RESULT: ${pass} passed, ${fail} failed =====`);
if (failures.length) console.log("Failures:\n - " + failures.join("\n - "));
process.exit(fail === 0 ? 0 : 1);
