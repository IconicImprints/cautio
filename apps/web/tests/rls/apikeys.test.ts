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

const NEW_TABLES = [
  "api_keys",
  "security_events",
  "detection_rules",
  "alerts",
] as const;

interface TestUser {
  id: string;
  email: string;
  jwt: string;
}

const createdUserIds: string[] = [];

async function makeUser(prefix: string): Promise<TestUser> {
  const email = uniqueEmail(`key-${prefix}`);
  const { id } = await adminCreateUser(email, PASSWORD, true);
  createdUserIds.push(id);
  const jwt = await signIn(email, PASSWORD);
  return { id, email, jwt };
}

async function makeProject(
  u: TestUser,
  name: string,
): Promise<string> {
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

describe("API key foundation (remote dev project)", () => {
  it("anon cannot read the new tables or call key/event RPCs", async () => {
    for (const table of NEW_TABLES) {
      const res = await rest(table);
      expect(
        res.status === 401 || res.status === 403 || res.data === "",
        `${table} anon status ${res.status}`,
      ).toBe(true);
    }
    // validate_api_key and ingest_event ARE executable by anon (machine
    // callers) but must return nothing for a bogus key.
    const v = await rpc("validate_api_key", {
      p_prefix: "cau_aaaaaaaa",
      p_secret: `cau_${"a".repeat(43)}`,
    });
    expect(v.status).toBe(200);
    expect(v.data).toEqual([]);
    const ing = await rpc("ingest_event", {
      p_prefix: "cau_aaaaaaaa",
      p_secret: `cau_${"a".repeat(43)}`,
      p_type: "t",
      p_severity: "info",
    });
    expect(ing.status).toBe(200);
    expect(ing.data).toBeNull();
    // create/revoke are authenticated-only.
    for (const fn of ["create_api_key", "revoke_api_key"]) {
      const r = await rpc(fn, fn === "create_api_key"
        ? { p_project_id: crypto.randomUUID(), p_name: "x" }
        : { p_key_id: crypto.randomUUID() });
      expect(r.status).toBeGreaterThanOrEqual(400);
    }
  });

  it("creates a key, returns the secret once, stores only a hash", async () => {
    const u = await makeUser("create");
    const projectId = await makeProject(u, "Keyed");

    const res = await rpc(
      "create_api_key",
      {
        p_project_id: projectId,
        p_name: "CI key",
        p_scopes: ["ingest"],
      },
      u.jwt,
    );
    expect(res.status).toBe(200);
    const key = res.data as {
      id: string;
      prefix: string;
      secret: string;
      scopes: string[];
    };
    expect(key.secret).toMatch(/^cau_[A-Za-z0-9_-]{43}$/);
    expect(key.prefix).toBe(key.secret.slice(0, 12));
    expect(key.scopes).toEqual(["ingest"]);

    // The stored row must not contain the plaintext secret. secret_hash is
    // column-revoked from authenticated, so select it explicitly safe cols.
    const rows = (await rest(
      "api_keys?select=id,org_id,project_id,name,prefix,scopes,created_by,created_at,expires_at,revoked_at,last_used_at",
      { jwt: u.jwt },
    )).data as {
      prefix: string;
    }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.prefix).toBe(key.prefix);

    // secret_hash itself must be unreadable.
    const hashAttempt = await rest("api_keys?select=secret_hash", { jwt: u.jwt });
    expect(Array.isArray(hashAttempt.data)).toBe(false);

    // A second key gets a different secret.
    const res2 = await rpc(
      "create_api_key",
      { p_project_id: projectId, p_name: "Second", p_scopes: ["ingest"] },
      u.jwt,
    );
    const key2 = res2.data as { secret: string };
    expect(key2.secret).not.toBe(key.secret);
  });

  it("validates keys: good, wrong secret, revoked, expired", async () => {
    const u = await makeUser("valid");
    const projectId = await makeProject(u, "Val");

    const mk = async (name: string, expiresAt?: string) =>
      (
        (await rpc(
          "create_api_key",
          {
            p_project_id: projectId,
            p_name: name,
            p_scopes: ["ingest"],
            p_expires_at: expiresAt ?? null,
          },
          u.jwt,
        )).data as { id: string; prefix: string; secret: string }
      );

    const good = await mk("good");
    const vGood = await rpc("validate_api_key", {
      p_prefix: good.prefix,
      p_secret: good.secret,
    });
    expect(vGood.status).toBe(200);
    expect((vGood.data as unknown[]).length).toBe(1);

    // Wrong secret and wrong prefix both return empty.
    for (const [p, s] of [
      [good.prefix, `cau_${"b".repeat(43)}`],
      [`cau_${"z".repeat(8)}`, good.secret],
    ] as const) {
      const v = await rpc("validate_api_key", { p_prefix: p, p_secret: s });
      expect(v.data).toEqual([]);
    }

    // Expired key fails validation.
    const expired = await mk(
      "expired",
      new Date(Date.now() - 60_000).toISOString(),
    );
    const vExp = await rpc("validate_api_key", {
      p_prefix: expired.prefix,
      p_secret: expired.secret,
    });
    expect(vExp.data).toEqual([]);

    // Revoked key fails validation.
    const revoke = await rpc("revoke_api_key", { p_key_id: good.id }, u.jwt);
    expect([200, 204]).toContain(revoke.status); // void function -> 204
    const vRev = await rpc("validate_api_key", {
      p_prefix: good.prefix,
      p_secret: good.secret,
    });
    expect(vRev.data).toEqual([]);
  });

  it("ingests events with dedupe and scope enforcement", async () => {
    const u = await makeUser("ingest");
    const projectId = await makeProject(u, "Ingest");

    const mk = async (name: string, scopes: string[]) =>
      (
        (await rpc(
          "create_api_key",
          { p_project_id: projectId, p_name: name, p_scopes: scopes },
          u.jwt,
        )).data as { prefix: string; secret: string }
      );

    const ing = await mk("ingester", ["ingest"]);
    const readOnly = await mk("reader", ["read"]);

    const ev = await rpc("ingest_event", {
      p_prefix: ing.prefix,
      p_secret: ing.secret,
      p_type: "auth.login_failed",
      p_severity: "warning",
      p_payload: { ip: "203.0.113.1" },
      p_dedupe_key: "evt-1",
    });
    expect(ev.status).toBe(200);
    expect(typeof ev.data).toBe("string");

    // Duplicate dedupe_key returns null.
    const dup = await rpc("ingest_event", {
      p_prefix: ing.prefix,
      p_secret: ing.secret,
      p_type: "auth.login_failed",
      p_severity: "warning",
      p_dedupe_key: "evt-1",
    });
    expect(dup.data).toBeNull();

    // read-scoped key cannot ingest: insufficient_scope, not a fake dedupe.
    const noScope = await rpc("ingest_event", {
      p_prefix: readOnly.prefix,
      p_secret: readOnly.secret,
      p_type: "x",
      p_severity: "info",
    });
    expect(errText(noScope.data)).toContain("insufficient_scope");

    // Invalid severity rejected with a clean error.
    const badSev = await rpc("ingest_event", {
      p_prefix: ing.prefix,
      p_secret: ing.secret,
      p_type: "x",
      p_severity: "fatal",
    });
    expect(badSev.status).toBeGreaterThanOrEqual(400);
    expect(errText(badSev.data)).toContain("invalid_severity");

    // Event row exists with correct attribution.
    const events = (await rest("security_events", { jwt: u.jwt })).data as {
      type: string;
      severity: string;
      project_id: string;
      payload: Record<string, unknown>;
      status: string;
    }[];
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "auth.login_failed",
      severity: "warning",
      project_id: projectId,
    });
    // status may already be claimed/processed by a concurrently-running
    // worker test file — ingestion correctness is what matters here.
    expect(["pending", "processing", "processed", "failed"]).toContain(
      events[0]!.status,
    );
    expect(events[0]!.payload.ip).toBe("203.0.113.1");
  });

  it("enforces tenant isolation on keys and events", async () => {
    const a = await makeUser("ta");
    const b = await makeUser("tb");
    const projectA = await makeProject(a, "TenantA");
    await makeProject(b, "TenantB");

    // B cannot create a key for A's project.
    const cross = await rpc(
      "create_api_key",
      { p_project_id: projectA, p_name: "evil", p_scopes: ["ingest"] },
      b.jwt,
    );
    expect(cross.status).toBeGreaterThanOrEqual(400);
    expect(errText(cross.data)).toMatch(/not_org_member|project_not_found/);

    // A creates a key + event; B sees nothing.
    const keyA = (
      (await rpc(
        "create_api_key",
        { p_project_id: projectA, p_name: "a-key", p_scopes: ["ingest"] },
        a.jwt,
      )).data as { prefix: string; secret: string }
    );
    await rpc("ingest_event", {
      p_prefix: keyA.prefix,
      p_secret: keyA.secret,
      p_type: "t",
      p_severity: "info",
    });

    for (const table of NEW_TABLES) {
      // api_keys.secret_hash is column-revoked: select explicit safe cols.
      const q =
        table === "api_keys"
          ? "api_keys?select=id,org_id,project_id,name,prefix,scopes,created_by,created_at,expires_at,revoked_at,last_used_at"
          : table;
      const res = await rest(q, { jwt: b.jwt });
      expect(
        Array.isArray(res.data) ? res.data.length : -1,
        `${table} visible to B`,
      ).toBe(0);
    }

    // B cannot revoke A's key (key_not_found or not_org_member).
    const keyRow = (await rest("api_keys?select=id", { jwt: a.jwt })).data as {
      id: string;
    }[];
    const rev = await rpc("revoke_api_key", { p_key_id: keyRow[0]!.id }, b.jwt);
    expect(rev.status).toBeGreaterThanOrEqual(400);
    expect(errText(rev.data)).toMatch(/key_not_found|not_org_member/);

    // B cannot write to the new tables directly.
    for (const table of NEW_TABLES) {
      const w = await rest(table, {
        jwt: b.jwt,
        method: "POST",
        body: {},
      });
      expect(
        w.status === 401 || w.status === 403,
        `${table} insert by B: ${w.status}`,
      ).toBe(true);
    }
  });

  it("rejects invalid key names, scopes and writes audit rows", async () => {
    const u = await makeUser("guard");
    const projectId = await makeProject(u, "Guarded");

    for (const [name, scopes, code] of [
      ["", ["ingest"], "invalid_key_name"],
      ["   ", ["ingest"], "invalid_key_name"],
      ["x".repeat(81), ["ingest"], "invalid_key_name"],
      ["ok", ["admin"], "invalid_scope"],
      ["ok", ["ingest", "delete"], "invalid_scope"],
    ] as const) {
      const res = await rpc(
        "create_api_key",
        { p_project_id: projectId, p_name: name, p_scopes: [...scopes] },
        u.jwt,
      );
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(errText(res.data)).toContain(code);
    }

    const good = await rpc(
      "create_api_key",
      { p_project_id: projectId, p_name: "audit-key", p_scopes: ["ingest"] },
      u.jwt,
    );
    const keyId = (good.data as { id: string }).id;
    await rpc("revoke_api_key", { p_key_id: keyId }, u.jwt);

    const orgs = (await rest("organizations", { jwt: u.jwt })).data as {
      id: string;
    }[];
    const audit = dbQuery(
      `select action, resource_type from public.audit_logs
       where org_id = '${orgs[0]!.id}' and action like 'api_key.%'`,
    ) as { action: string; resource_type: string }[];
    expect(audit.map((r) => r.action).sort()).toEqual([
      "api_key.created",
      "api_key.revoked",
    ]);
    for (const r of audit) expect(r.resource_type).toBe("api_key");
  });

  it("catalog hardening for the new functions", () => {
    const funcs = dbQuery(
      `select p.proname, p.proconfig
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname in ('api_key_scopes_valid','create_api_key',
           'revoke_api_key','validate_api_key','ingest_event')`,
    ) as { proname: string; proconfig: string[] | null }[];
    expect(funcs).toHaveLength(5);
    for (const f of funcs) {
      expect(f.proconfig?.some((c) => c.includes('search_path=""'))).toBe(true);
    }

    const priv = dbQuery(
      `select
         has_function_privilege('anon','public.create_api_key(uuid,text,text[],timestamptz)','execute') as anon_create,
         has_function_privilege('anon','public.revoke_api_key(uuid)','execute') as anon_revoke,
         has_function_privilege('anon','public.validate_api_key(text,text)','execute') as anon_validate,
         has_function_privilege('anon','public.ingest_event(text,text,text,text,jsonb,jsonb,text,timestamptz)','execute') as anon_ingest,
         has_function_privilege('authenticated','public.create_api_key(uuid,text,text[],timestamptz)','execute') as auth_create`,
    ) as Record<string, boolean>[];
    expect(priv[0]).toMatchObject({
      anon_create: false,
      anon_revoke: false,
      anon_validate: true,
      anon_ingest: true,
      auth_create: true,
    });

    const grants = dbQuery(
      `select grantee, table_name, privilege_type
       from information_schema.role_table_grants
       where table_schema = 'public'
         and table_name in ('api_keys','security_events','detection_rules','alerts')
         and grantee in ('anon','authenticated')
       order by grantee, table_name`,
    ) as { grantee: string; table_name: string; privilege_type: string }[];
    for (const g of grants) {
      if (g.grantee === "anon") {
        throw new Error(`anon has ${g.privilege_type} on ${g.table_name}`);
      }
      expect(g.privilege_type).toBe("SELECT");
    }
    // api_keys uses column-level grants (secret_hash excluded), so it does
    // not appear in role_table_grants; the other three tables do.
    expect(grants.filter((g) => g.grantee === "authenticated")).toHaveLength(3);

    // Column privileges: authenticated may read safe api_keys columns but
    // never secret_hash.
    const cols = dbQuery(
      `select column_name, privilege_type
       from information_schema.column_privileges
       where table_schema = 'public' and table_name = 'api_keys'
         and grantee = 'authenticated'`,
    ) as { column_name: string; privilege_type: string }[];
    expect(cols.some((c) => c.column_name === "secret_hash")).toBe(false);
    expect(cols.some((c) => c.column_name === "prefix")).toBe(true);
  });
});
