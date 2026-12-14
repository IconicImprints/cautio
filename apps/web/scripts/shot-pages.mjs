// Phase 9 UI sweep: captures every important page with a real authenticated
// session (fresh confirmed user + project + seeded rule/key/event).
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = path.join(webRoot, ".screenshots", "phase9");
mkdirSync(OUT, { recursive: true });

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

const shot = async (page, url, name) => {
  await page.goto(`${BASE}${url}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  console.log("shot", name);
};

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

// public pages
await shot(page, "/", "landing");
await shot(page, "/login", "login");
await shot(page, "/signup", "signup");
await shot(page, "/status", "status");

// fresh user -> onboarding page
const email = `shots9+${Date.now()}@example.invalid`;
const password = "shot-password-1";
const user = await (await fetch(`${SUPA}/auth/v1/admin/users`, {
  method: "POST", headers: H_SVC,
  body: JSON.stringify({ email, password, email_confirm: true }),
})).json();
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
await page.fill('input[type="email"]', email);
await page.fill('input[type="password"]', password);
await page.click('button[type="submit"]');
await page.waitForURL(/onboarding|\/app/, { timeout: 20000 });
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(OUT, "onboarding.png"), fullPage: true });
console.log("shot onboarding");

// ensure a project exists via the real RPC (form path already screenshotted)
const token = (await (await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: H_PUB, body: JSON.stringify({ email, password }),
})).json()).access_token;
const H_USER = { apikey: PUB, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
const rpcU = (fn, args) => fetch(`${SUPA}/rest/v1/rpc/${fn}`, { method: "POST", headers: H_USER, body: JSON.stringify(args) }).then(r => r.json());
const projectId = await rpcU("create_project", { p_name: `Shot ${Date.now() % 100000}`, p_environment: "development" });
console.log("project", projectId, page.url());
const apiKey = await rpcU("create_api_key", { p_project_id: projectId, p_name: "demo", p_scopes: ["ingest"] });
await rpcU("create_detection_rule", {
  p_project_id: projectId, p_name: "brute force", p_type: "event_threshold",
  p_config: { event_type: "auth.login_failed", window_minutes: 15, threshold: 2, severity: "warning" },
  p_enabled: true,
});
for (let i = 0; i < 3; i++) {
  await fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey.secret}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "auth.login_failed", severity: "warning", source: { provider: "shots" }, payload: { username: "demo" } }),
  });
}
execFileSync("node", ["scripts/process-events.ts", "50", "5"], { cwd: webRoot, encoding: "utf8", shell: process.platform === "win32" });

const base = `/app/${projectId}`;
for (const [path_, name] of [
  [`${base}`, "overview"],
  [`${base}/events`, "events"],
  [`${base}/rules`, "rules"],
  [`${base}/alerts`, "alerts"],
  [`${base}/keys`, "keys"],
  [`${base}/notifications`, "notifications"],
]) {
  await shot(page, path_, name);
}

await browser.close();
await fetch(`${SUPA}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: H_SVC });
console.log("done");
