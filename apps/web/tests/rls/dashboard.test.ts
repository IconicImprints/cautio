import { afterAll, describe, expect, it } from "vitest";
import {
  adminCreateUser,
  adminDeleteUser,
  dbQuery,
  rest,
  rpc,
  serviceKey,
  signIn,
  SUPABASE_URL,
  uniqueEmail,
} from "./helpers";

const PASSWORD = "rls-test-password-1";

interface TestUser {
  id: string;
  email: string;
  jwt: string;
}

const createdUserIds: string[] = [];

async function makeUser(prefix: string): Promise<TestUser> {
  const email = uniqueEmail(`dash-${prefix}`);
  const { id } = await adminCreateUser(email, PASSWORD, true);
  createdUserIds.push(id);
  const jwt = await signIn(email, PASSWORD);
  return { id, email, jwt };
}

async function makeProject(u: TestUser, name: string): Promise<string> {
  const res = await rpc(
    "create_project",
    { p_name: name, p_environment: "development" },
    u.jwt,
  );
  expect(res.status).toBe(200);
  return res.data as string;
}

function errText(data: unknown): string {
  if (typeof data === "string") return data;
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    return JSON.stringify(o.message ?? o.error ?? o);
  }
  return String(data);
}

function svcHeaders() {
  return {
    apikey: serviceKey(),
    Authorization: `Bearer ${serviceKey()}`,
    "Content-Type": "application/json",
  };
}

afterAll(async () => {
  if (createdUserIds.length === 0) return;
  const ids = createdUserIds.map((id) => `"${id}"`).join(",");
  const members = await fetch(
    `${SUPABASE_URL}/rest/v1/org_members?user_id=in.(${ids})&select=org_id`,
    { headers: svcHeaders() },
  );
  const rows = (await members.json()) as { org_id: string }[];
  const orgIds = [...new Set(rows.map((r) => r.org_id))];
  if (orgIds.length > 0) {
    await fetch(
      `${SUPABASE_URL}/rest/v1/organizations?id=in.(${orgIds.map((o) => `"${o}"`).join(",")})`,
      { method: "DELETE", headers: svcHeaders() },
    );
  }
  for (const id of createdUserIds) {
    await adminDeleteUser(id).catch(() => {});
  }
});

describe("dashboard RPCs (remote dev project)", () => {
  it("detection rule CRUD works and enforces tenancy", async () => {
    const a = await makeUser("ra");
    const b = await makeUser("rb");
    const projectA = await makeProject(a, "RulesA");
    await makeProject(b, "RulesB");

    // Create.
    const create = await rpc(
      "create_detection_rule",
      {
        p_project_id: projectA,
        p_name: "Repeated failures",
        p_type: "event_threshold",
        p_config: { event_type: "auth.login_failed", threshold: 5, window_minutes: 10 },
        p_enabled: true,
      },
      a.jwt,
    );
    expect(create.status).toBe(200);
    const ruleId = create.data as string;
    expect(ruleId).toMatch(/^[0-9a-f-]{36}$/);

    // B cannot create a rule on A's project.
    const cross = await rpc(
      "create_detection_rule",
      {
        p_project_id: projectA,
        p_name: "evil",
        p_type: "x",
        p_config: {},
        p_enabled: true,
      },
      b.jwt,
    );
    expect(cross.status).toBeGreaterThanOrEqual(400);
    expect(errText(cross.data)).toMatch(/not_org_member|project_not_found/);

    // Validation: bad name/type/config rejected.
    for (const args of [
      { p_name: "", p_type: "t", p_config: {} },
      { p_name: "x".repeat(81), p_type: "t", p_config: {} },
      { p_name: "n", p_type: "", p_config: {} },
      { p_name: "n", p_type: "t", p_config: [1, 2] },
    ]) {
      const bad = await rpc(
        "create_detection_rule",
        {
          p_project_id: projectA,
          p_name: args.p_name,
          p_type: args.p_type,
          p_config: args.p_config,
          p_enabled: true,
        },
        a.jwt,
      );
      expect(bad.status).toBeGreaterThanOrEqual(400);
      expect(errText(bad.data)).toContain("invalid_rule");
    }

    // B sees none of A's rules; cannot update or delete them.
    const bRules = (await rest("detection_rules", { jwt: b.jwt })).data as unknown[];
    expect(bRules).toHaveLength(0);
    const bUpd = await rpc(
      "update_detection_rule",
      {
        p_rule_id: ruleId,
        p_name: "hijack",
        p_type: "x",
        p_config: {},
        p_enabled: false,
      },
      b.jwt,
    );
    expect(bUpd.status).toBeGreaterThanOrEqual(400);
    const bDel = await rpc("delete_detection_rule", { p_rule_id: ruleId }, b.jwt);
    expect(bDel.status).toBeGreaterThanOrEqual(400);

    // A updates and deletes.
    const upd = await rpc(
      "update_detection_rule",
      {
        p_rule_id: ruleId,
        p_name: "Repeated failures v2",
        p_type: "event_threshold",
        p_config: { event_type: "auth.login_failed", threshold: 10, window_minutes: 10 },
        p_enabled: false,
      },
      a.jwt,
    );
    expect([200, 204]).toContain(upd.status);
    const rules = (await rest("detection_rules", { jwt: a.jwt })).data as {
      id: string;
      name: string;
      enabled: boolean;
      config: Record<string, unknown>;
    }[];
    expect(rules).toHaveLength(1);
    expect(rules[0]).toMatchObject({
      name: "Repeated failures v2",
      enabled: false,
    });
    expect(rules[0]!.config.threshold).toBe(10);

    const del = await rpc("delete_detection_rule", { p_rule_id: ruleId }, a.jwt);
    expect([200, 204]).toContain(del.status);
    const after = (await rest("detection_rules", { jwt: a.jwt })).data as unknown[];
    expect(after).toHaveLength(0);

    // Audit trail exists.
    const orgs = (await rest("organizations", { jwt: a.jwt })).data as {
      id: string;
    }[];
    const audit = dbQuery(
      `select action from public.audit_logs
       where org_id = '${orgs[0]!.id}' and resource_type = 'detection_rule'`,
    ) as { action: string }[];
    expect(audit.map((r) => r.action).sort()).toEqual([
      "detection_rule.created",
      "detection_rule.deleted",
      "detection_rule.updated",
    ]);
  });

  it("set_alert_status transitions and enforces tenancy", async () => {
    const a = await makeUser("aa");
    const b = await makeUser("ab");
    const projectA = await makeProject(a, "AlertsA");
    await makeProject(b, "AlertsB");

    // Seed an alert via service role (no write RPC exists yet — generation
    // is a later phase; this tests visibility + status transitions).
    const orgsA = (await rest("organizations", { jwt: a.jwt })).data as {
      id: string;
    }[];
    const ins = await fetch(`${SUPABASE_URL}/rest/v1/alerts`, {
      method: "POST",
      headers: { ...svcHeaders(), Prefer: "return=representation" },
      body: JSON.stringify({
        org_id: orgsA[0]!.id,
        project_id: projectA,
        severity: "warning",
        title: "Test alert",
        message: "seeded",
        status: "open",
      }),
    });
    expect(ins.status).toBe(201);
    const [alert] = (await ins.json()) as { id: string }[];

    // B cannot see or transition A's alert.
    const bAlerts = (await rest("alerts", { jwt: b.jwt })).data as unknown[];
    expect(bAlerts).toHaveLength(0);
    const bSet = await rpc(
      "set_alert_status",
      { p_alert_id: alert!.id, p_status: "resolved" },
      b.jwt,
    );
    expect(bSet.status).toBeGreaterThanOrEqual(400);

    // Invalid status rejected.
    const bad = await rpc(
      "set_alert_status",
      { p_alert_id: alert!.id, p_status: "bogus" },
      a.jwt,
    );
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect(errText(bad.data)).toContain("invalid_alert_status");

    // A acknowledges then resolves.
    for (const s of ["acknowledged", "resolved"] as const) {
      const r = await rpc(
        "set_alert_status",
        { p_alert_id: alert!.id, p_status: s },
        a.jwt,
      );
      expect([200, 204]).toContain(r.status);
    }
    const rows = (await rest("alerts", { jwt: a.jwt })).data as {
      status: string;
      resolved_at: string | null;
    }[];
    expect(rows[0]).toMatchObject({ status: "resolved" });
    expect(rows[0]!.resolved_at).not.toBeNull();
  });

  it("anon cannot call the new RPCs", async () => {
    for (const [fn, args] of [
      ["create_detection_rule", { p_project_id: crypto.randomUUID(), p_name: "x", p_type: "t" }],
      ["update_detection_rule", { p_rule_id: crypto.randomUUID(), p_name: "x", p_type: "t", p_config: {}, p_enabled: true }],
      ["delete_detection_rule", { p_rule_id: crypto.randomUUID() }],
      ["set_alert_status", { p_alert_id: crypto.randomUUID(), p_status: "open" }],
      ["detection_rule_input_valid", { p_name: "x", p_type: "t", p_config: {} }],
    ] as const) {
      const r = await rpc(fn, args as Record<string, unknown>);
      expect(r.status, fn).toBeGreaterThanOrEqual(400);
    }
  });
});
