// Phase 12 focused regression: alert-on-threshold, no duplicate alerts on
// re-run, revoked key 401, worker auth enforcement, cross-org isolation.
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
const svcKey = JSON.parse(execFileSync(BIN, ["projects","api-keys","--project-ref",REF,"-o","json"],{cwd:repoRoot,encoding:"utf8",shell:process.platform==="win32"})).find(k=>k.name==="service_role").api_key;
const H_SVC = { apikey: svcKey, Authorization: `Bearer ${svcKey}`, "Content-Type": "application/json" };

let pass = 0, fail = 0;
const check = (n, c, x = "") => { if (c) pass++; else fail++; console.log(`  ${c ? "PASS" : "FAIL"} ${n} ${x}`); };

const mkUser = async (tag) => {
  const email = `p12-${tag}-${Date.now()}@example.invalid`, password = "P12!Passw0rd";
  const u = await (await fetch(`${SUPA}/auth/v1/admin/users`,{method:"POST",headers:H_SVC,body:JSON.stringify({email,password,email_confirm:true})})).json();
  const jwt = (await (await fetch(`${SUPA}/auth/v1/token?grant_type=password`,{method:"POST",headers:{apikey:PUB,"Content-Type":"application/json"},body:JSON.stringify({email,password})})).json()).access_token;
  return { id: u.id, jwt };
};
const rpcUser = (fn, args, jwt) => fetch(`${SUPA}/rest/v1/rpc/${fn}`,{method:"POST",headers:{apikey:PUB,Authorization:`Bearer ${jwt}`,"Content-Type":"application/json"},body:JSON.stringify(args)}).then(async r=>({s:r.status,d:await r.json().catch(()=>null)}));
const ingest = (key, body) => fetch(`${BASE}/v1/events`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${key}`},body:JSON.stringify(body)});
const worker = (secret) => fetch(`${BASE}/api/internal/worker`,{headers:{Authorization:`Bearer ${secret}`}});
const alertCount = (proj) => fetch(`${SUPA}/rest/v1/alerts?project_id=eq.${proj}&select=id`,{headers:H_SVC}).then(r=>r.json()).then(a=>a.length);

// --- worker auth ---
check("worker no auth -> 401", (await worker("")).status === 401);
check("worker wrong secret -> 401", (await worker("wrong-secret")).status === 401);

// --- org A: threshold + dedupe ---
const A = await mkUser("a");
const projA = (await rpcUser("create_project",{p_name:"p12a",p_environment:"development"},A.jwt)).d;
const keyA = (await rpcUser("create_api_key",{p_project_id:projA,p_name:"k",p_scopes:["ingest"]},A.jwt)).d;
await rpcUser("create_detection_rule",{p_project_id:projA,p_name:"brute",p_type:"event_threshold",p_config:{event_type:"auth.login_failed",window_minutes:15,threshold:3,severity:"warning"},p_enabled:true},A.jwt);
for (let i=0;i<3;i++) await ingest(keyA.secret,{type:"auth.login_failed",severity:"warning",payload:{i}});
const w1 = await (await worker("phase11-journey-secret")).json();
check("worker processed 3", w1.processed >= 3, JSON.stringify(w1));
const c1 = await alertCount(projA);
check("alert generated (>=1)", c1 >= 1, `alerts=${c1}`);
const w2 = await (await worker("phase11-journey-secret")).json();
const c2 = await alertCount(projA);
check("re-run: no new alerts", c2 === c1 && w2.claimed === 0, `before=${c1} after=${c2} claimed=${w2.claimed}`);

// --- revoked key ---
const keys = await fetch(`${SUPA}/rest/v1/api_keys?project_id=eq.${projA}&select=id&limit=1`,{headers:{apikey:PUB,Authorization:`Bearer ${A.jwt}`}}).then(r=>r.json());
await rpcUser("revoke_api_key",{p_key_id:keys[0].id},A.jwt);
check("revoked key -> 401", (await ingest(keyA.secret,{type:"t",severity:"info"})).status === 401);

// --- org B isolation ---
const B = await mkUser("b");
const eventsB = await fetch(`${SUPA}/rest/v1/security_events?project_id=eq.${projA}&select=id`,{headers:{apikey:PUB,Authorization:`Bearer ${B.jwt}`}}).then(r=>r.json());
check("cross-org events invisible", Array.isArray(eventsB) && eventsB.length === 0, JSON.stringify(eventsB).slice(0,80));
const projB = await fetch(`${SUPA}/rest/v1/projects?id=eq.${projA}&select=id`,{headers:{apikey:PUB,Authorization:`Bearer ${B.jwt}`}}).then(r=>r.json());
check("cross-org project invisible", Array.isArray(projB) && projB.length === 0);

await fetch(`${SUPA}/auth/v1/admin/users/${A.id}`,{method:"DELETE",headers:H_SVC});
await fetch(`${SUPA}/auth/v1/admin/users/${B.id}`,{method:"DELETE",headers:H_SVC});
console.log(`\n== ${pass} passed, ${fail} failed ==`);
process.exit(fail ? 1 : 0);
