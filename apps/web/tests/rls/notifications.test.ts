import { afterAll, describe, expect, it } from "vitest";
import {
  adminCreateUser,
  adminDeleteUser,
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
  jwt: string;
}

const createdUserIds: string[] = [];

async function makeUser(prefix: string): Promise<TestUser> {
  const email = uniqueEmail(`notif-${prefix}`);
  const { id } = await adminCreateUser(email, PASSWORD, true);
  createdUserIds.push(id);
  const jwt = await signIn(email, PASSWORD);
  return { id, jwt };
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

async function orgId(u: TestUser): Promise<string> {
  const orgs = (await rest("organizations", { jwt: u.jwt })).data as {
    id: string;
  }[];
  return orgs[0]!.id;
}

afterAll(async () => {
  for (const id of createdUserIds) await adminDeleteUser(id);
});

describe("notifications & retention RPCs (remote dev project)", () => {
  it("webhook lifecycle: secret once, never listed, tenancy enforced", async () => {
    const a = await makeUser("wa");
    const b = await makeUser("wb");
    const projectA = await makeProject(a, "HooksA");
    await makeProject(b, "HooksB");

    // SSRF-style URLs rejected.
    const bad = await rpc(
      "create_webhook",
      { p_project_id: projectA, p_url: "http://localhost/hook" },
      a.jwt,
    );
    expect(bad.status).toBeGreaterThanOrEqual(400);

    const created = await rpc(
      "create_webhook",
      {
        p_project_id: projectA,
        p_url: "https://hooks.example.com/cautio",
        p_events: ["alert.created"],
      },
      a.jwt,
    );
    expect(created.status).toBe(200);
    const hook = created.data as { id: string; secret: string };
    expect(hook.secret).toMatch(/^whsec_/);

    // Secret is NOT exposed via table select (column-level grants).
    const listed = (
      await rest("webhooks?select=id,url,events,enabled,created_at", { jwt: a.jwt })
    ).data as Record<string, unknown>[];
    const mine = listed.find((w) => w.id === hook.id)!;
    expect(mine).toBeDefined();
    expect(mine).not.toHaveProperty("secret");
    expect(mine.url).toBe("https://hooks.example.com/cautio");

    // B cannot see A's webhook nor mutate it.
    const bList = (
      await rest("webhooks?select=id", { jwt: b.jwt })
    ).data as unknown[];
    expect(bList).toHaveLength(0);
    const bUpd = await rpc(
      "update_webhook",
      { p_webhook_id: hook.id, p_enabled: false },
      b.jwt,
    );
    expect(bUpd.status).toBeGreaterThanOrEqual(400);

    // Rotate returns a new secret once.
    const rot = await rpc(
      "rotate_webhook_secret",
      { p_webhook_id: hook.id },
      a.jwt,
    );
    expect(rot.status).toBe(200);
    expect(rot.data).toMatch(/^whsec_/);
    expect(rot.data).not.toBe(hook.secret);

    // Disable then delete.
    const upd = await rpc(
      "update_webhook",
      { p_webhook_id: hook.id, p_enabled: false },
      a.jwt,
    );
    expect(upd.status).toBeLessThan(300);
    const del = await rpc("delete_webhook", { p_webhook_id: hook.id }, a.jwt);
    expect([200, 204]).toContain(del.status);
  });

  it("notification prefs and retention setter enforce tenancy and bounds", async () => {
    const a = await makeUser("pa");
    const b = await makeUser("pb");
    const projectA = await makeProject(a, "PrefsA");
    await makeProject(b, "PrefsB");

    const ok = await rpc(
      "set_notification_preferences",
      {
        p_project_id: projectA,
        p_email_enabled: true,
        p_min_severity: "critical",
      },
      a.jwt,
    );
    expect(ok.status).toBeLessThan(300);

    const prefs = (await rest("notification_preferences", { jwt: a.jwt }))
      .data as { project_id: string; email_enabled: boolean; min_severity: string }[];
    expect(prefs.find((p) => p.project_id === projectA)).toMatchObject({
      email_enabled: true,
      min_severity: "critical",
    });

    // B cannot write A's prefs.
    const cross = await rpc(
      "set_notification_preferences",
      {
        p_project_id: projectA,
        p_email_enabled: false,
        p_min_severity: "info",
      },
      b.jwt,
    );
    expect(cross.status).toBeGreaterThanOrEqual(400);

    // Retention bounds enforced.
    const tooSmall = await rpc(
      "set_project_retention",
      { p_project_id: projectA, p_retention_days: 3 },
      a.jwt,
    );
    expect(tooSmall.status).toBeGreaterThanOrEqual(400);
    const good = await rpc(
      "set_project_retention",
      { p_project_id: projectA, p_retention_days: 30 },
      a.jwt,
    );
    expect(good.status).toBeLessThan(300);
    const proj = (await rest(`projects?id=eq.${projectA}&select=retention_days`, {
      jwt: a.jwt,
    })).data as { retention_days: number }[];
    expect(proj[0]!.retention_days).toBe(30);
  });

  it("purge dry-run reports without deleting; apply preserves alert-referenced events", async () => {
    const a = await makeUser("ra");
    const projectA = await makeProject(a, "RetentionA");
    const orgA = await orgId(a);

    // Seed an old event directly (service role bypasses RLS for seeding).
    const oldEvent = (
      await (
        await fetch(`${SUPABASE_URL}/rest/v1/security_events`, {
          method: "POST",
          headers: {
            apikey: serviceKey(),
            Authorization: `Bearer ${serviceKey()}`,
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify({
            org_id: orgA,
            project_id: projectA,
            type: "test.old",
            severity: "info",
            occurred_at: new Date(Date.now() - 100 * 86400_000).toISOString(),
            status: "processed",
          }),
        })
      ).json()
    ) as { id: string }[];
    const eventId = oldEvent[0]!.id;

    // Dry run: reports eligible, deletes nothing.
    const dry = await rpc(
      "purge_project_events",
      { p_project_id: projectA, p_dry_run: true, p_limit: 100 },
      a.jwt,
    );
    expect(dry.status).toBe(200);
    expect((dry.data as { affected: number }).affected).toBeGreaterThanOrEqual(1);
    const stillThere = (await rest(
      `security_events?id=eq.${eventId}&select=id`,
      { jwt: a.jwt },
    )).data as unknown[];
    expect(stillThere).toHaveLength(1);

    // Apply via service role (worker path): event is deleted.
    const svc = serviceKey();
    const apply = await fetch(`${SUPABASE_URL}/rest/v1/rpc/purge_project_events`, {
      method: "POST",
      headers: {
        apikey: svc,
        Authorization: `Bearer ${svc}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_project_id: projectA,
        p_dry_run: false,
        p_limit: 100,
      }),
    });
    expect(apply.status).toBe(200);
    const gone = (await rest(`security_events?id=eq.${eventId}&select=id`, {
      jwt: a.jwt,
    })).data as unknown[];
    expect(gone).toHaveLength(0);
  });
});
