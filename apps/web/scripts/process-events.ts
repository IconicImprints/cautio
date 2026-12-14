// Event processing worker. Claims pending security_events via
// claim_security_events (service role), evaluates enabled detection rules,
// inserts alerts, and completes each event. Idempotent: events are claimed
// once, alerts dedupe on (event_id, rule_id), failures retry up to 5
// attempts then go 'dead'.
//
// Usage: node scripts/process-events.ts [batchSize] [maxBatches]
// The service key is fetched at runtime into memory only — never stored.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  evaluateRule,
  extractField,
  parseRuleConfig,
  type DetectionRuleLike,
  type SecurityEventLike,
} from "../src/lib/detection/evaluate.ts";

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const SUPABASE_BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";
const SPAWN_OPTS = {
  cwd: repoRoot,
  encoding: "utf8" as const,
  stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"],
  shell: process.platform === "win32",
};

function envLocal(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(path.join(webRoot, ".env.local"), "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
}

const env = envLocal();
const URL_BASE = env.NEXT_PUBLIC_SUPABASE_URL!;
const REF = new URL(URL_BASE).hostname.split(".")[0]!;

let svc: string | undefined;
function serviceKey(): string {
  if (svc) return svc;
  const out = execFileSync(
    SUPABASE_BIN,
    ["projects", "api-keys", "--project-ref", REF, "-o", "json"],
    SPAWN_OPTS,
  );
  const keys = JSON.parse(out) as { name: string; api_key: string }[];
  svc = keys.find((k) => k.name === "service_role")!.api_key;
  return svc!;
}

const headers = () => ({
  apikey: serviceKey(),
  Authorization: `Bearer ${serviceKey()}`,
  "Content-Type": "application/json",
});

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn} -> ${res.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}

async function rest<T>(pathQuery: string): Promise<T> {
  const res = await fetch(`${URL_BASE}/rest/v1/${pathQuery}`, { headers: headers() });
  if (!res.ok) throw new Error(`rest ${pathQuery} -> ${res.status}`);
  return (await res.json()) as T;
}

async function postAlert(alert: {
  org_id: string;
  project_id: string;
  rule_id: string;
  event_id: string;
  severity: string;
  title: string;
  message: string;
}): Promise<void> {
  // Unique index on (event_id, rule_id) makes this idempotent; ignore 409.
  const res = await fetch(`${URL_BASE}/rest/v1/alerts`, {
    method: "POST",
    headers: { ...headers(), Prefer: "return=minimal" },
    body: JSON.stringify(alert),
  });
  if (!res.ok && res.status !== 409) {
    throw new Error(`insert alert -> ${res.status}`);
  }
}

interface EventRow extends SecurityEventLike {
  org_id: string;
}

async function processEvent(
  event: EventRow,
  rules: DetectionRuleLike[],
): Promise<number> {
  let alerts = 0;
  for (const rule of rules) {
    const cfg = parseRuleConfig(rule.type, rule.config);
    if (!cfg.ok) continue;
    // Window stats: events of the rule's type within the window.
    const since = new Date(
      new Date(event.occurred_at).getTime() - cfg.windowMinutes * 60_000,
    ).toISOString();
    const typeFilter = cfg.eventType ?? event.type;
    const base =
      `security_events?project_id=eq.${event.project_id}` +
      `&type=eq.${encodeURIComponent(typeFilter)}` +
      `&occurred_at=gte.${since}` +
      `&occurred_at=lte.${encodeURIComponent(event.occurred_at)}` +
      `&select=id,source,payload`;

    let typeCount = 0;
    let distinctCount = 0;
    if (cfg.kind === "event_threshold") {
      const rows = await rest<{ id: string }[]>(`${base}&limit=10000`);
      typeCount = rows.length;
    } else {
      const rows = await rest<{ id: string; source: unknown; payload: unknown }[]>(
        `${base}&limit=10000`,
      );
      typeCount = rows.length;
      const ev: SecurityEventLike = {
        ...event,
        source: (event.source ?? {}) as Record<string, unknown>,
        payload: (event.payload ?? {}) as Record<string, unknown>,
      };
      const values = new Set<string>();
      for (const r of rows) {
        const fake: SecurityEventLike = {
          ...ev,
          source: (r.source ?? {}) as Record<string, unknown>,
          payload: (r.payload ?? {}) as Record<string, unknown>,
        };
        const v = extractField(fake, cfg.field!);
        if (v != null) values.add(v);
      }
      distinctCount = values.size;
    }

    const match = evaluateRule(rule, event, { typeCount, distinctCount });
    if (match) {
      await postAlert({
        org_id: event.org_id,
        project_id: event.project_id,
        rule_id: match.ruleId,
        event_id: event.id,
        severity: match.severity,
        title: match.title,
        message: match.message,
      });
      alerts += 1;
    }
  }
  return alerts;
}

async function main() {
  const batch = Math.min(Math.max(Number(process.argv[2]) || 50, 1), 500);
  const maxBatches = Math.min(Math.max(Number(process.argv[3]) || 20, 1), 100);
  let processed = 0;
  let failed = 0;
  let alerts = 0;

  for (let i = 0; i < maxBatches; i++) {
    const events = await rpc<EventRow[]>("claim_security_events", { p_limit: batch });
    if (!events || events.length === 0) break;

    // Group rules by project for this batch.
    const projectIds = [...new Set(events.map((e) => e.project_id))];
    const ruleRows = await rest<DetectionRuleLike[]>(
      `detection_rules?project_id=in.(${projectIds.map((p) => `"${p}"`).join(",")})&enabled=eq.true&select=id,project_id,name,type,config,enabled`,
    );
    const rulesByProject = new Map<string, DetectionRuleLike[]>();
    for (const r of ruleRows ?? []) {
      if (!r.project_id) continue;
      const list = rulesByProject.get(r.project_id) ?? [];
      list.push(r);
      rulesByProject.set(r.project_id, list);
    }

    for (const event of events) {
      try {
        const rules = rulesByProject.get(event.project_id) ?? [];
        alerts += await processEvent(event, rules);
        await rpc("complete_event_processing", {
          p_event_id: event.id,
          p_status: "processed",
        });
        processed += 1;
      } catch (e) {
        failed += 1;
        const msg = e instanceof Error ? e.message.slice(0, 500) : "unknown";
        try {
          await rpc("complete_event_processing", {
            p_event_id: event.id,
            p_status: "failed",
            p_error: msg,
          });
        } catch {
          /* leave claimed; stale-claim reclaim will retry */
        }
        console.error(`event ${event.id} failed: ${msg}`);
      }
    }
    console.log(`batch ${i + 1}: claimed ${events.length}, processed so far ${processed}, alerts ${alerts}`);
  }

  console.log(`done: processed=${processed} failed=${failed} alerts=${alerts}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
