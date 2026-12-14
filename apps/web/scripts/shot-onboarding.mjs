// Phase 8 screenshot: authenticated project overview (onboarding checklist +
// feedback card). Creates a fresh confirmed user + project via the admin API,
// signs in through the real login form, captures the overview page.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const OUT = path.join(webRoot, ".screenshots", "phase8");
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

const email = `shots8+${Date.now()}@example.invalid`;
const password = "shot-password-1";
const created = await (await fetch(`${SUPA}/auth/v1/admin/users`, {
  method: "POST", headers: H_SVC,
  body: JSON.stringify({ email, password, email_confirm: true }),
})).json();
const userId = created.id;

const token = (await (await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: H_PUB, body: JSON.stringify({ email, password }),
})).json()).access_token;
const H_USER = { apikey: PUB, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

// create org membership + project through the real RPCs
await fetch(`${SUPA}/rest/v1/rpc/create_organization`, {
  method: "POST", headers: H_USER, body: JSON.stringify({ p_name: "Shot Org" }),
});
const projectId = (await (await fetch(`${SUPA}/rest/v1/rpc/create_project`, {
  method: "POST", headers: H_USER,
  body: JSON.stringify({ p_name: "Demo Project", p_environment: "development" }),
})).json());
console.log("project", projectId);

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
await page.fill('input[name="email"], input[type="email"]', email);
await page.fill('input[name="password"], input[type="password"]', password);
await page.click('button[type="submit"]');
await page.waitForURL(/\/app/, { timeout: 20000 });
await page.goto(`${BASE}/app/${projectId}`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(OUT, "overview-onboarding.png"), fullPage: true });

// open the feedback form for a second shot
await page.getByRole("button", { name: "Send feedback" }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(OUT, "feedback-form.png"), fullPage: true });

await browser.close();
await fetch(`${SUPA}/auth/v1/admin/users/${userId}`, { method: "DELETE", headers: H_SVC });
console.log("done");
