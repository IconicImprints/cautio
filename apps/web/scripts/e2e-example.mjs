// Phase 8 E2E: example auth service -> Cautio ingest -> worker -> alert.
// Exercises the exact path a beta developer follows. Requires `next start`.
import { execFileSync, spawn } from "node:child_process";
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

const email = `e2e8+${Date.now()}@example.invalid`;
const password = "e2e-password-1";
const user = await (await fetch(`${SUPA}/auth/v1/admin/users`, {
  method: "POST", headers: H_SVC,
  body: JSON.stringify({ email, password, email_confirm: true }),
})).json();
const token = (await (await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
  method: "POST", headers: H_PUB, body: JSON.stringify({ email, password }),
})).json()).access_token;
const H_USER = { apikey: PUB, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
const rpcU = (fn, args) => fetch(`${SUPA}/rest/v1/rpc/${fn}`, { method: "POST", headers: H_USER, body: JSON.stringify(args) }).then(r => r.json().then(d => ({ status: r.status, data: d })));

await rpcU("create_organization", { p_name: "E2E Org" });
const projectId = (await rpcU("create_project", { p_name: "E2E", p_environment: "development" })).data;
const apiKey = (await rpcU("create_api_key", { p_project_id: projectId, p_name: "demo", p_scopes: ["ingest"] })).data;
check("project + api key created", !!projectId && !!apiKey?.secret);

const ruleId = (await rpcU("create_detection_rule", {
  p_project_id: projectId, p_name: "brute force", p_type: "event_threshold",
  p_config: { event_type: "auth.login_failed", window_minutes: 15, threshold: 3, severity: "warning" },
  p_enabled: true,
})).data;
check("detection rule created", !!ruleId);

// start the example auth service
const srv = spawn("node", [path.join(repoRoot, "examples/auth-events/server.mjs")], {
  env: { ...process.env, CAUTIO_API_KEY: apiKey.secret, CAUTIO_API_URL: BASE, PORT: "3199" },
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise((res, rej) => { srv.stdout.once("data", res); setTimeout(() => rej(new Error("server start timeout")), 10000); });

const login = (u, p) => fetch("http://localhost:3199/login", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ user: u, password: p }),
}).then(r => r.status);

check("valid login -> 200", (await login("demo", "hunter2")) === 200);
check("bad login -> 401", (await login("demo", "wrong")) === 401);
for (let i = 0; i < 3; i++) await login("demo", `bad-${i}`);
await new Promise(r => setTimeout(r, 1500)); // let fire-and-forget ingests land

// run the worker
const out = execFileSync("node", ["scripts/process-events.ts", "50", "10"], {
  cwd: webRoot, encoding: "utf8", shell: process.platform === "win32",
});
console.log(out.trim().split("\n").slice(-2).join("\n"));

const alerts = await fetch(`${SUPA}/rest/v1/alerts?project_id=eq.${projectId}&select=id,severity,title`, { headers: H_USER }).then(r => r.json());
check("alert generated from example events", Array.isArray(alerts) && alerts.length >= 1, JSON.stringify(alerts));

srv.kill();
await fetch(`${SUPA}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: H_SVC });
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
