import { afterAll, describe, expect, it } from "vitest";
import {
  adminCreateUser,
  adminDeleteUser,
  rest,
  rpc,
  serviceKey,
  signIn,
  SUPABASE_URL,
  PUBLISHABLE_KEY,
  uniqueEmail,
} from "./helpers";

const PASSWORD = "rls-test-password-1";
const createdUserIds: string[] = [];

async function makeUser(prefix: string) {
  const email = uniqueEmail(`proc-${prefix}`);
  const { id } = await adminCreateUser(email, PASSWORD, true);
  createdUserIds.push(id);
  return { id, email, jwt: await signIn(email, PASSWORD) };
}

function svcHeaders() {
  return {
    apikey: serviceKey(),
    Authorization: `Bearer ${serviceKey()}`,
    "Content-Type": "application/json",
  };
}

afterAll(async () => {
  for (const id of createdUserIds) await adminDeleteUser(id).catch(() => {});
});

describe("event processing + rate limit (remote dev)", () => {
  it("rate_limit_hit is atomic, shared and anon-callable", async () => {
    const key = `test:${crypto.randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        rpc("rate_limit_hit", { p_key: key, p_limit: 5, p_window_seconds: 60 }),
      ),
    );
    const allowed = results.filter((r) => r.status === 200 && (r.data as { allowed: boolean }).allowed);
    expect(allowed).toHaveLength(5);
    //Buckets table is not readable by clients.
    const tbl = await rest("rate_limit_buckets");
    expect(tbl.status === 401 || tbl.status === 403 || tbl.data === "").toBe(true);
  });

  it("claim/complete are service-role only; full pipeline works", async () => {
    const u = await makeUser("pipe");
    const create = await rpc(
      "create_project",
      { p_name: "Pipe", p_environment: "development" },
      u.jwt,
    );
    const projectId = create.data as string;
    const key = (
      (await rpc(
        "create_api_key",
        { p_project_id: projectId, p_name: "k", p_scopes: ["ingest"] },
        u.jwt,
      )).data as { prefix: string; secret: string }
    );
    const orgs = (await rest("organizations", { jwt: u.jwt })).data as { id: string }[];

    // Seed an enabled threshold rule (5 events in 15m).
    const rule = await rpc(
      "create_detection_rule",
      {
        p_project_id: projectId,
        p_name: "Burst",
        p_type: "event_threshold",
        p_config: { event_type: "t.burst", window_minutes: 15, threshold: 3 },
        p_enabled: true,
      },
      u.jwt,
    );
    expect(rule.status).toBe(200);

    // Ingest 3 events with the same dedupe-free types.
    for (let i = 0; i < 3; i++) {
      const ing = await rpc("ingest_event", {
        p_prefix: key.prefix,
        p_secret: key.secret,
        p_type: "t.burst",
        p_severity: "info",
      });
      expect(typeof ing.data).toBe("string");
    }

    // claim/complete denied for normal users.
    const denied = await rpc("claim_security_events", { p_limit: 10 }, u.jwt);
    expect(denied.status).toBeGreaterThanOrEqual(400);

    // Service role claims, processes (simulate worker completion), alerts.
    const claimed = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_security_events`, {
      method: "POST",
      headers: svcHeaders(),
      body: JSON.stringify({ p_limit: 50 }),
    });
    expect(claimed.status).toBe(200);
    const events = (await claimed.json()) as { id: string; project_id: string }[];
    const mine = events.filter((e) => e.project_id === projectId);
    expect(mine.length).toBeGreaterThanOrEqual(3);

    // Simulate the worker: insert an alert for the last event + complete all.
    const last = mine[mine.length - 1]!;
    const ruleId = rule.data as string;
    const ins = await fetch(`${SUPABASE_URL}/rest/v1/alerts`, {
      method: "POST",
      headers: { ...svcHeaders(), Prefer: "return=minimal" },
      body: JSON.stringify({
        org_id: orgs[0]!.id,
        project_id: projectId,
        rule_id: ruleId,
        event_id: last.id,
        severity: "warning",
        title: "Burst",
        message: "test",
      }),
    });
    expect([200, 201]).toContain(ins.status);
    // Duplicate insert -> unique violation (dedupe).
    const dup = await fetch(`${SUPABASE_URL}/rest/v1/alerts`, {
      method: "POST",
      headers: svcHeaders(),
      body: JSON.stringify({
        org_id: orgs[0]!.id,
        project_id: projectId,
        rule_id: ruleId,
        event_id: last.id,
        severity: "warning",
        title: "Burst",
        message: "test",
      }),
    });
    expect(dup.status).toBe(409);

    for (const e of mine) {
      const done = await fetch(`${SUPABASE_URL}/rest/v1/rpc/complete_event_processing`, {
        method: "POST",
        headers: svcHeaders(),
        body: JSON.stringify({ p_event_id: e.id, p_status: "processed" }),
      });
      expect([200, 204]).toContain(done.status);
    }
    // Re-claim returns none of ours (idempotent).
    const reclaim = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_security_events`, {
      method: "POST",
      headers: svcHeaders(),
      body: JSON.stringify({ p_limit: 500 }),
    });
    const again = (await reclaim.json()) as { project_id: string }[];
    expect(again.filter((e) => e.project_id === projectId)).toHaveLength(0);
  });
});

describe("phase 7 hardening", () => {
  it("occurred_at is clamped to sane bounds", async () => {
    const u = await makeUser("clamp");
    const projectId = (await rpc("create_project", { p_name: "Clamp", p_environment: "development" }, u.jwt)).data as string;
    const key = ((await rpc("create_api_key", { p_project_id: projectId, p_name: "k", p_scopes: ["ingest"] }, u.jwt)).data as { prefix: string; secret: string });
    const ing = await rpc("ingest_event", {
      p_prefix: key.prefix, p_secret: key.secret, p_type: "t.clamp", p_severity: "info",
      p_occurred_at: "1990-01-01T00:00:00Z",
    });
    expect(typeof ing.data).toBe("string");
    const rows = (await rest(`security_events?id=eq.${ing.data}&select=occurred_at`, { jwt: u.jwt })).data as { occurred_at: string }[];
    const age = Date.now() - new Date(rows[0]!.occurred_at).getTime();
    expect(age).toBeLessThan(401 * 86400_000);
    expect(age).toBeGreaterThan(0);
  });

  it("public_status is anon-callable and returns only aggregates", async () => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/public_status`, {
      method: "POST",
      headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${PUBLISHABLE_KEY}`, "Content-Type": "application/json" },
      body: "{}",
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data).toHaveProperty("worker_last_status");
    expect(data).toHaveProperty("ingest_pending");
    // No sensitive fields.
    const keys = Object.keys(data);
    expect(keys).not.toContain("service_key");
    expect(keys.some((k) => /secret|payload|email/i.test(k))).toBe(false);
  });
});
