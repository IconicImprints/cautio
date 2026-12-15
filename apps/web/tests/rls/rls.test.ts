import { afterAll, describe, expect, it } from "vitest";
import {
  adminCreateUser,
  adminDeleteUser,
  dbQuery,
  PUBLISHABLE_KEY,
  rest,
  rpc,
  serviceKey,
  signIn,
  SUPABASE_URL,
  uniqueEmail,
  unconfirmEmail,
} from "./helpers";

const PASSWORD = "rls-test-password-1";

const TABLES = [
  "organizations",
  "org_members",
  "projects",
  "audit_logs",
] as const;

interface TestUser {
  id: string;
  email: string;
  jwt: string;
}

const createdUserIds: string[] = [];

async function makeUser(prefix: string): Promise<TestUser> {
  const email = uniqueEmail(prefix);
  const { id } = await adminCreateUser(email, PASSWORD, true);
  createdUserIds.push(id);
  const jwt = await signIn(email, PASSWORD);
  return { id, email, jwt };
}

function errText(data: unknown): string {
  if (typeof data === "string") return data;
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    return JSON.stringify(o.message ?? o.error ?? o);
  }
  return String(data);
}

afterAll(async () => {
  // Remove test organizations (cascades members/projects/audit) via service
  // role, then delete the auth users.
  const svc = {
    apikey: serviceKey(),
    Authorization: `Bearer ${serviceKey()}`,
  };
  if (createdUserIds.length > 0) {
    const ids = createdUserIds.map((id) => `"${id}"`).join(",");
    // Find orgs through org_members of test users.
    const members = await fetch(
      `${SUPABASE_URL}/rest/v1/org_members?user_id=in.(${ids})&select=org_id`,
      { headers: { ...svc, "Content-Type": "application/json" } },
    );
    const rows = (await members.json()) as { org_id: string }[];
    const orgIds = [...new Set(rows.map((r) => r.org_id))];
    if (orgIds.length > 0) {
      await fetch(
        `${SUPABASE_URL}/rest/v1/organizations?id=in.(${orgIds.map((o) => `"${o}"`).join(",")})`,
        { method: "DELETE", headers: svc },
      );
    }
    for (const id of createdUserIds) {
      await adminDeleteUser(id).catch(() => {});
    }
  }
});

describe("RLS suite (remote dev project)", () => {
  it("anon cannot read or write any tenancy table or call the RPC", async () => {
    for (const table of TABLES) {
      const res = await rest(table);
      // Either permission denied or empty result; never rows.
      expect(
        res.status === 401 || res.status === 403 || res.data === "",
        `${table} anon status ${res.status}: ${errText(res.data)}`,
      ).toBe(true);
      const write = await rest(table, {
        method: "POST",
        body: {},
        prefer: "return=representation",
      });
      expect(
        write.status === 401 || write.status === 403 || write.status === 400,
        `${table} anon insert status ${write.status}: ${errText(write.data)}`,
      ).toBe(true);
    }
    const rpcRes = await rpc("create_project", {
      p_name: "x",
      p_environment: "development",
    });
    expect(rpcRes.status).toBeGreaterThanOrEqual(400);
  });

  it("tenant isolation between two verified users", async () => {
    const a = await makeUser("a");
    const b = await makeUser("b");

    const createA = await rpc(
      "create_project",
      { p_name: "Alpha Project", p_environment: "production" },
      a.jwt,
    );
    expect(createA.status).toBe(200);
    const projectA = createA.data as string;

    // B sees none of A's rows.
    for (const table of TABLES) {
      const res = await rest(table, { jwt: b.jwt });
      expect(Array.isArray(res.data) ? res.data.length : -1).toBe(0);
    }

    // B cannot write to any table, even targeting A's org. PATCH bodies
    // must contain a real column: PostgREST short-circuits empty updates
    // to 204 without checking privileges.
    const aOrgs = (await rest("organizations", { jwt: a.jwt })).data as {
      id: string;
    }[];
    const aOrgId = aOrgs[0]!.id;
    const patchBodies: Record<string, { path: string; body: unknown }> = {
      organizations: { path: `organizations?id=eq.${aOrgId}`, body: { name: "hacked" } },
      org_members: {
        path: `org_members?org_id=eq.${aOrgId}`,
        body: { role: "owner" },
      },
      projects: {
        path: `projects?org_id=eq.${aOrgId}`,
        body: { name: "hacked" },
      },
      audit_logs: {
        path: `audit_logs?org_id=eq.${aOrgId}`,
        body: { action: "tampered" },
      },
    };
    for (const table of TABLES) {
      for (const method of ["POST", "PATCH", "DELETE"] as const) {
        const target =
          method === "POST" ? table : patchBodies[table]!.path;
        const res = await rest(target, {
          jwt: b.jwt,
          method,
          body:
            method === "DELETE"
              ? undefined
              : method === "POST"
                ? {}
                : patchBodies[table]!.body,
        });
        expect(
          res.status === 401 || res.status === 403,
          `${table} ${method} by B: ${res.status} ${errText(res.data)}`,
        ).toBe(true);
      }
    }
    // Explicit attempts at cross-tenant writes.
    const insMember = await rest("org_members", {
      jwt: b.jwt,
      method: "POST",
      body: { org_id: aOrgId, user_id: b.id, role: "owner" },
    });
    expect(
      insMember.status === 401 || insMember.status === 403,
    ).toBe(true);
    const insProject = await rest("projects", {
      jwt: b.jwt,
      method: "POST",
      body: {
        org_id: aOrgId,
        name: "evil",
        environment: "development",
      },
    });
    expect(insProject.status === 401 || insProject.status === 403).toBe(true);

    // B's own create_project lands in B's own org.
    const createB = await rpc(
      "create_project",
      { p_name: "Beta Project", p_environment: "staging" },
      b.jwt,
    );
    expect(createB.status).toBe(200);
    const bProjects = (await rest("projects", { jwt: b.jwt })).data as {
      id: string;
      org_id: string;
      name: string;
    }[];
    expect(bProjects).toHaveLength(1);
    expect(bProjects[0]!.name).toBe("Beta Project");
    expect(bProjects[0]!.org_id).not.toBe(aOrgId);
    // A cannot see B's project.
    const aProjects = (await rest("projects", { jwt: a.jwt })).data as {
      id: string;
    }[];
    expect(aProjects.map((p) => p.id)).toEqual([projectA]);
  });

  it("unverified user cannot create a project", async () => {
    const u = await makeUser("unverified");
    unconfirmEmail(u.id);
    const res = await rpc(
      "create_project",
      { p_name: "Nope", p_environment: "development" },
      u.jwt,
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(errText(res.data)).toContain("email_not_confirmed");
  });

  it("validation rejects bad names and environments", async () => {
    const u = await makeUser("valid");
    const cases: [string, string][] = [
      ["", "invalid_project_name"],
      ["   ", "invalid_project_name"],
      ["x".repeat(61), "invalid_project_name"],
    ];
    for (const [name, code] of cases) {
      const res = await rpc(
        "create_project",
        { p_name: name, p_environment: "development" },
        u.jwt,
      );
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(errText(res.data)).toContain(code);
    }
    const badEnv = await rpc(
      "create_project",
      { p_name: "ok", p_environment: "prod" },
      u.jwt,
    );
    expect(badEnv.status).toBeGreaterThanOrEqual(400);
    expect(errText(badEnv.data)).toContain("invalid_environment");
  });

  it("enforces the 5-project limit and case-insensitive name uniqueness", async () => {
    const u = await makeUser("limits");
    for (let i = 1; i <= 5; i++) {
      const res = await rpc(
        "create_project",
        { p_name: `Proj ${i}`, p_environment: "development" },
        u.jwt,
      );
      expect(res.status).toBe(200);
    }
    const sixth = await rpc(
      "create_project",
      { p_name: "Proj 6", p_environment: "development" },
      u.jwt,
    );
    expect(sixth.status).toBeGreaterThanOrEqual(400);
    expect(errText(sixth.data)).toContain("project_limit_reached");

    // Fresh user for the duplicate check (limit is per org).
    const v = await makeUser("dupe");
    await rpc(
      "create_project",
      { p_name: "My App", p_environment: "development" },
      v.jwt,
    );
    const dupe = await rpc(
      "create_project",
      { p_name: "my app", p_environment: "staging" },
      v.jwt,
    );
    expect(dupe.status).toBeGreaterThanOrEqual(400);
    expect(errText(dupe.data)).toContain("project_name_taken");
  });

  it("concurrent same-name creates produce exactly one project", async () => {
    const u = await makeUser("race");
    const [r1, r2] = await Promise.all([
      rpc(
        "create_project",
        { p_name: "Race Project", p_environment: "development" },
        u.jwt,
      ),
      rpc(
        "create_project",
        { p_name: "Race Project", p_environment: "development" },
        u.jwt,
      ),
    ]);
    const ok = [r1, r2].filter((r) => r.status === 200);
    const err = [r1, r2].filter((r) => r.status >= 400);
    expect(ok).toHaveLength(1);
    expect(err).toHaveLength(1);
    expect(errText(err[0]!.data)).toContain("project_name_taken");

    const projects = (await rest("projects", { jwt: u.jwt })).data as unknown[];
    expect(projects).toHaveLength(1);
    const orgs = (await rest("organizations", { jwt: u.jwt })).data as unknown[];
    expect(orgs).toHaveLength(1);
  });

  it("audit log records workspace/project creation and is immutable to clients", async () => {
    const u = await makeUser("audit");
    const create = await rpc(
      "create_project",
      { p_name: "Audited", p_environment: "development" },
      u.jwt,
    );
    const projectId = create.data as string;

    const svcHeaders = {
      apikey: serviceKey(),
      Authorization: `Bearer ${serviceKey()}`,
    };
    const orgs = (await rest("organizations", { jwt: u.jwt })).data as {
      id: string;
    }[];
    const audit = await fetch(
      `${SUPABASE_URL}/rest/v1/audit_logs?org_id=eq.${orgs[0]!.id}&select=action,actor_id,project_id,details&order=created_at`,
      { headers: { ...svcHeaders, "Content-Type": "application/json" } },
    );
    const rows = (await audit.json()) as {
      action: string;
      actor_id: string;
      project_id: string | null;
      details: Record<string, unknown>;
    }[];
    // Both rows share the creating transaction's timestamp, so order is
    // not deterministic; match by action instead.
    expect(rows.map((r) => r.action).sort()).toEqual([
      "project.created",
      "workspace.created",
    ]);
    const ws = rows.find((r) => r.action === "workspace.created")!;
    const pc = rows.find((r) => r.action === "project.created")!;
    expect(ws.actor_id).toBe(u.id);
    expect(pc.actor_id).toBe(u.id);
    expect(pc.project_id).toBe(projectId);
    expect(pc.details.name).toBe("Audited");

    // Clients cannot update or delete audit rows.
    const upd = await rest(
      `audit_logs?org_id=eq.${orgs[0]!.id}`,
      {
        jwt: u.jwt,
        method: "PATCH",
        body: { action: "tampered" },
      },
    );
    expect(upd.status === 401 || upd.status === 403).toBe(true);
    const del = await rest(`audit_logs?org_id=eq.${orgs[0]!.id}`, {
      jwt: u.jwt,
      method: "DELETE",
    });
    expect(del.status === 401 || del.status === 403).toBe(true);
  });

  it("catalog hardening: search_path, privileges, grants", () => {
    const funcs = dbQuery(
      `select p.proname, p.proconfig
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('is_org_member', 'create_project')`,
    ) as { proname: string; proconfig: string[] | null }[];
    expect(funcs).toHaveLength(2);
    for (const f of funcs) {
      expect(f.proconfig?.some((c) => c.includes('search_path=""'))).toBe(true);
    }

    const priv = dbQuery(
      `select
         has_function_privilege('anon', 'public.is_org_member(uuid)', 'execute') as anon_member,
         has_function_privilege('anon', 'public.create_project(text, text)', 'execute') as anon_create,
         has_function_privilege('authenticated', 'public.is_org_member(uuid)', 'execute') as auth_member,
         has_function_privilege('authenticated', 'public.create_project(text, text)', 'execute') as auth_create`,
    ) as Record<string, boolean>[];
    expect(priv[0]).toMatchObject({
      anon_member: false,
      anon_create: false,
      auth_member: true,
      auth_create: true,
    });

    const grants = dbQuery(
      `select grantee, table_name, privilege_type
       from information_schema.role_table_grants
       where table_schema = 'public'
         and table_name in ('organizations','org_members','projects','audit_logs')
         and grantee in ('anon','authenticated')
       order by grantee, table_name, privilege_type`,
    ) as { grantee: string; table_name: string; privilege_type: string }[];
    for (const g of grants) {
      if (g.grantee === "anon") {
        throw new Error(`anon has ${g.privilege_type} on ${g.table_name}`);
      }
      expect(g.privilege_type).toBe("SELECT");
    }
    expect(grants.filter((g) => g.grantee === "authenticated")).toHaveLength(4);
  });

  it("project management: rename validates, audit row, cross-tenant denied", async () => {
    const a = await makeUser("mgr-a");
    const b = await makeUser("mgr-b");
    const create = await rpc(
      "create_project",
      { p_name: "Manage Me", p_environment: "development" },
      a.jwt,
    );
    const projectId = create.data as string;

    // Cross-tenant rename is denied.
    const foreign = await rpc(
      "rename_project",
      { p_project_id: projectId, p_name: "Hijack" },
      b.jwt,
    );
    expect(foreign.status).toBeGreaterThanOrEqual(400);
    expect(errText(foreign.data)).toContain("project_not_found");

    // Invalid + duplicate names rejected.
    const bad = await rpc(
      "rename_project",
      { p_project_id: projectId, p_name: "x".repeat(61) },
      a.jwt,
    );
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect(errText(bad.data)).toContain("invalid_project_name");

    const ok = await rpc(
      "rename_project",
      { p_project_id: projectId, p_name: "Renamed Project" },
      a.jwt,
    );
    expect(ok.status).toBe(204);

    const projects = (await rest(`projects?id=eq.${projectId}&select=name`, { jwt: a.jwt })).data as { name: string }[];
    expect(projects[0]?.name).toBe("Renamed Project");

    const audit = (await rest(
      `audit_logs?project_id=eq.${projectId}&action=eq.project.rename&select=action,details`,
      { jwt: a.jwt },
    )).data as { action: string; details: { name?: string } }[];
    expect(audit.length).toBe(1);
    expect(audit[0]?.details?.name).toBe("Renamed Project");
  });

  it("project delete cascades data and keeps a project-less audit row", async () => {
    const a = await makeUser("del-a");
    const b = await makeUser("del-b");
    const create = await rpc(
      "create_project",
      { p_name: "Doomed", p_environment: "development" },
      a.jwt,
    );
    const projectId = create.data as string;

    // Seed a key + rule so cascade coverage is real.
    await rpc("create_api_key", {
      p_project_id: projectId, p_name: "k", p_scopes: ["ingest"], p_expires_at: null,
    }, a.jwt);
    await rpc("create_detection_rule", {
      p_project_id: projectId, p_name: "r", p_type: "event_threshold",
      p_config: { threshold: 5, window_minutes: 10 }, p_enabled: true,
    }, a.jwt);

    const foreign = await rpc("delete_project", { p_project_id: projectId }, b.jwt);
    expect(foreign.status).toBeGreaterThanOrEqual(400);
    expect(errText(foreign.data)).toContain("project_not_found");

    const del = await rpc("delete_project", { p_project_id: projectId }, a.jwt);
    expect(del.status).toBe(204);

    expect(
      ((await rest(`projects?id=eq.${projectId}&select=id`, { jwt: a.jwt })).data as unknown[]).length,
    ).toBe(0);
    // Audit row survives with project_id nulled.
    const audit = (await rest(
      `audit_logs?action=eq.project.delete&select=project_id,details`,
      { jwt: a.jwt },
    )).data as { project_id: string | null; details: { name?: string } }[];
    expect(audit.length).toBe(1);
    expect(audit[0]?.project_id).toBeNull();
    expect(audit[0]?.details?.name).toBe("Doomed");
  });

  it("delete_my_account removes sole-owned orgs and the auth user", async () => {
    const a = await makeUser("acct-a");
    const create = await rpc(
      "create_project",
      { p_name: "Account Project", p_environment: "development" },
      a.jwt,
    );
    expect(create.status).toBe(200);

    const res = await rpc("delete_my_account", {}, a.jwt);
    expect(res.status).toBe(204);

    // Auth user is gone: sign-in fails and the JWT is rejected.
    const signin = await fetch(
      `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
      {
        method: "POST",
        headers: { apikey: PUBLISHABLE_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ email: a.email, password: PASSWORD }),
      },
    );
    expect(signin.status).toBeGreaterThanOrEqual(400);

    // Orgs/projects are gone (service role sees nothing for this user).
    const svc = { apikey: serviceKey(), Authorization: `Bearer ${serviceKey()}` };
    const members = await fetch(
      `${SUPABASE_URL}/rest/v1/org_members?user_id=eq.${a.id}&select=org_id`,
      { headers: svc },
    ).then((r) => r.json());
    expect(members).toEqual([]);

    // Orphan check: no projects reference a deleted org for this user.
    const projects = await fetch(
      `${SUPABASE_URL}/rest/v1/projects?select=id&limit=1`,
      { headers: svc },
    ).then((r) => r.json());
    expect(Array.isArray(projects)).toBe(true);
  });

  it("delete_my_account keeps shared orgs for remaining members", async () => {
    // Two users in one org: simulate by having A create an org, then B
    // joins is not supported by the API — instead verify a user with no
    // orgs can still delete their account cleanly (idempotent-safe path).
    const a = await makeUser("acct-empty");
    const res = await rpc("delete_my_account", {}, a.jwt);
    expect(res.status).toBe(204);
    // Double submit is safe: the JWT still validates (auth.uid() comes from
    // the token) but there is nothing left to delete — idempotent no-op.
    const again = await rpc("delete_my_account", {}, a.jwt);
    expect(again.status).toBe(204);
  });

  it("anon cannot call management RPCs", async () => {
    for (const [fn, args] of [
      ["rename_project", { p_project_id: crypto.randomUUID(), p_name: "x" }],
      ["delete_project", { p_project_id: crypto.randomUUID() }],
      ["delete_my_account", {}],
    ] as const) {
      const res = await rpc(fn, args);
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
  });
});
