import { afterAll, describe, expect, it } from "vitest";
import {
  adminCreateUser,
  adminDeleteUser,
  dbQuery,
  rest,
  rpc,
  signIn,
  uniqueEmail,
} from "./helpers";
import { GET as statusGET } from "@/app/v1/users/[externalId]/status/route";
import { POST as syncPOST } from "@/app/v1/users/sync/route";
import { SUPABASE_URL, PUBLISHABLE_KEY } from "./helpers";

process.env.NEXT_PUBLIC_SUPABASE_URL = SUPABASE_URL;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = PUBLISHABLE_KEY;

const PASSWORD = "rls-test-password-1";
const createdUserIds: string[] = [];
const createdOrgIds: string[] = [];

interface TestUser {
  id: string;
  email: string;
  jwt: string;
}

async function makeUser(prefix: string): Promise<TestUser> {
  const email = uniqueEmail(`usr-${prefix}`);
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
  const orgs = (await rest("organizations", { jwt: u.jwt })).data as {
    id: string;
  }[];
  createdOrgIds.push(...orgs.map((o) => o.id));
  return res.data as string;
}

async function makeKey(
  u: TestUser,
  projectId: string,
  scopes: string[] = ["ingest"],
): Promise<{ id: string; prefix: string; secret: string }> {
  const res = await rpc(
    "create_api_key",
    { p_project_id: projectId, p_name: "k", p_scopes: scopes },
    u.jwt,
  );
  expect(res.status).toBe(200);
  return res.data as { id: string; prefix: string; secret: string };
}

function errText(data: unknown): string {
  if (typeof data === "string") return data;
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    return JSON.stringify(o.message ?? o.error ?? o);
  }
  return String(data);
}

async function ingestUser(
  key: { prefix: string; secret: string },
  externalId: string,
  email?: string,
): Promise<void> {
  const res = await rpc("ingest_event", {
    p_prefix: key.prefix,
    p_secret: key.secret,
    p_type: "auth.login",
    p_severity: "info",
    p_payload: { user_id: externalId, ...(email ? { email } : {}) },
  });
  expect(typeof res.data).toBe("string");
}

afterAll(async () => {
  for (const id of createdUserIds) await adminDeleteUser(id).catch(() => {});
  if (createdOrgIds.length) {
    const ids = createdOrgIds.map((id) => `'${id}'`).join(",");
    dbQuery(
      `delete from public.organizations where id in (${ids})`,
    );
  }
});

describe("app user sync", () => {
  it("ingest upserts app_users from payload user_id + email", async () => {
    const u = await makeUser("sync");
    const projectId = await makeProject(u, "Users");
    const key = await makeKey(u, projectId);

    await ingestUser(key, "u-42", "u42@example.com");
    const rows = (await rest(
      `app_users?project_id=eq.${projectId}&select=external_id,email,status`,
      { jwt: u.jwt },
    )).data as { external_id: string; email: string; status: string }[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      external_id: "u-42",
      email: "u42@example.com",
      status: "active",
    });

    // A second event keeps one row and refreshes last_seen.
    await ingestUser(key, "u-42");
    const rows2 = (await rest(
      `app_users?project_id=eq.${projectId}&select=id`,
      { jwt: u.jwt },
    )).data as unknown[];
    expect(rows2).toHaveLength(1);
  });

  it("get_user_status: unknown is active/known=false, synced is known", async () => {
    const u = await makeUser("status");
    const projectId = await makeProject(u, "Status");
    const key = await makeKey(u, projectId);

    const unknown = await rpc("get_user_status", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_external_id: "never-seen",
    });
    expect(unknown.status).toBe(200);
    expect(unknown.data).toMatchObject({
      external_id: "never-seen",
      status: "active",
      known: false,
    });

    await ingestUser(key, "u-7", "u7@example.com");
    const known = await rpc("get_user_status", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_external_id: "u-7",
    });
    expect(known.data).toMatchObject({
      external_id: "u-7",
      status: "active",
      known: true,
    });

    // sync_app_user upserts without an event.
    const synced = await rpc("sync_app_user", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_external_id: "u-8",
      p_email: "u8@example.com",
    });
    expect(synced.data).toMatchObject({
      external_id: "u-8",
      status: "active",
      known: true,
    });
  });

  it("rejects bad credentials and out-of-scope keys", async () => {
    const u = await makeUser("scope");
    const projectId = await makeProject(u, "Scope");
    const key = await makeKey(u, projectId);
    const readOnly = await makeKey(u, projectId, ["read"]);

    const bad = await rpc("get_user_status", {
      p_prefix: key.prefix,
      p_secret: "wrong-secret",
      p_external_id: "u-1",
    });
    expect(bad.data).toBeNull();

    for (const fn of ["get_user_status", "sync_app_user"] as const) {
      const args =
        fn === "get_user_status"
          ? { p_prefix: readOnly.prefix, p_secret: readOnly.secret, p_external_id: "u" }
          : { p_prefix: readOnly.prefix, p_secret: readOnly.secret, p_external_id: "u" };
      const r = await rpc(fn, args);
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(errText(r.data)).toContain("insufficient_scope");
    }
  });
});

describe("occurred_at clamping regression", () => {
  it("2020 clamps to ~now-400d and 2030 to ~now+1h", async () => {
    const u = await makeUser("clamp2");
    const projectId = await makeProject(u, "Clamp2");
    const key = await makeKey(u, projectId);

    const old = await rpc("ingest_event", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_type: "t.old",
      p_severity: "info",
      p_occurred_at: "2020-01-01T00:00:00Z",
    });
    const future = await rpc("ingest_event", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_type: "t.future",
      p_severity: "info",
      p_occurred_at: "2030-01-01T00:00:00Z",
    });
    expect(typeof old.data).toBe("string");
    expect(typeof future.data).toBe("string");

    const rows = (await rest(
      `security_events?id=in.(${old.data},${future.data})&select=id,occurred_at`,
      { jwt: u.jwt },
    )).data as { id: string; occurred_at: string }[];
    const byId = new Map(rows.map((r) => [r.id, new Date(r.occurred_at).getTime()]));
    const now = Date.now();

    const oldTs = byId.get(old.data as string)!;
    // 400 days ago, give or take a couple of minutes for test latency.
    expect(Math.abs(oldTs - (now - 400 * 86400_000))).toBeLessThan(300_000);

    const futTs = byId.get(future.data as string)!;
    expect(Math.abs(futTs - (now + 3600_000))).toBeLessThan(300_000);
  });
});

describe("moderation RPCs", () => {
  it("ban -> status banned, moderation + audit rows written", async () => {
    const u = await makeUser("ban");
    const projectId = await makeProject(u, "Ban");
    const key = await makeKey(u, projectId);
    await ingestUser(key, "u-ban");

    const ban = await rpc("set_user_ban", {
      p_project_id: projectId,
      p_external_id: "u-ban",
      p_action: "ban",
      p_reason: "credential stuffing",
    }, u.jwt);
    expect([200, 204]).toContain(ban.status);

    const status = await rpc("get_user_status", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_external_id: "u-ban",
    });
    expect(status.data).toMatchObject({
      status: "banned",
      banned_until: null,
      reason: "credential stuffing",
      known: true,
    });

    const mods = (await rest(
      `moderation_actions?project_id=eq.${projectId}&select=action,reason`,
      { jwt: u.jwt },
    )).data as { action: string; reason: string }[];
    expect(mods).toEqual([{ action: "ban", reason: "credential stuffing" }]);

    const audits = (await rest(
      `audit_logs?project_id=eq.${projectId}&select=action,resource_type`,
      { jwt: u.jwt },
    )).data as { action: string; resource_type: string }[];
    expect(audits).toContainEqual({
      action: "user.banned",
      resource_type: "app_user",
    });
  });

  it("temp ban expires at read time; unban restores active", async () => {
    const u = await makeUser("tempban");
    const projectId = await makeProject(u, "TempBan");
    const key = await makeKey(u, projectId);
    await ingestUser(key, "u-tb");

    const expires = new Date(Date.now() + 3600_000).toISOString();
    const tb = await rpc("set_user_ban", {
      p_project_id: projectId,
      p_external_id: "u-tb",
      p_action: "temp_ban",
      p_reason: "rate abuse",
      p_expires_at: expires,
    }, u.jwt);
    expect([200, 204]).toContain(tb.status);

    const banned = await rpc("get_user_status", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_external_id: "u-tb",
    });
    expect(banned.data).toMatchObject({ status: "banned" });

    // Force expiry, then the same row reads active.
    dbQuery(
      `update public.app_users set banned_until = now() - interval '1 minute'
       where project_id = '${projectId}' and external_id = 'u-tb'`,
    );
    const expired = await rpc("get_user_status", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_external_id: "u-tb",
    });
    expect(expired.data).toMatchObject({ status: "active" });

    const un = await rpc("set_user_ban", {
      p_project_id: projectId,
      p_external_id: "u-tb",
      p_action: "unban",
    }, u.jwt);
    expect([200, 204]).toContain(un.status);
    const after = await rpc("get_user_status", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_external_id: "u-tb",
    });
    expect(after.data).toMatchObject({ status: "active", reason: null });
  });

  it("validates reason, expiry, action, user and membership", async () => {
    const u = await makeUser("valid");
    const other = await makeUser("other");
    const projectId = await makeProject(u, "Valid");
    await makeProject(other, "Other");
    const key = await makeKey(u, projectId);
    await ingestUser(key, "u-v");

    const call = (args: Record<string, unknown>, jwt?: string) =>
      rpc("set_user_ban", {
        p_project_id: projectId,
        p_external_id: "u-v",
        p_action: "ban",
        ...args,
      }, jwt ?? u.jwt);

    // Missing / oversized reason.
    for (const reason of [null, "x".repeat(501)]) {
      const r = await call({ p_reason: reason });
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(errText(r.data)).toContain("invalid_reason");
    }
    // Bad action.
    const badAction = await rpc("set_user_ban", {
      p_project_id: projectId,
      p_external_id: "u-v",
      p_action: "delete",
      p_reason: "r",
    }, u.jwt);
    expect(errText(badAction.data)).toContain("invalid_action");
    // Unknown user.
    const noUser = await call({ p_external_id: "ghost", p_reason: "r" });
    expect(errText(noUser.data)).toContain("user_not_found");
    // Cross-tenant: the other user's JWT cannot moderate this project.
    const cross = await call({ p_reason: "r" }, other.jwt);
    expect(errText(cross.data)).toContain("project_not_found");
    // Anon cannot call it at all.
    const anonRpc = await rpc("set_user_ban", {
      p_project_id: projectId,
      p_external_id: "u-v",
      p_action: "ban",
      p_reason: "r",
    });
    expect(anonRpc.status).toBeGreaterThanOrEqual(400);

    // temp_ban expiry validation.
    for (const exp of [
      null,
      new Date(Date.now() - 1000).toISOString(),
      new Date(Date.now() + 400 * 86400_000).toISOString(),
    ]) {
      const r = await rpc("set_user_ban", {
        p_project_id: projectId,
        p_external_id: "u-v",
        p_action: "temp_ban",
        p_reason: "r",
        p_expires_at: exp,
      }, u.jwt);
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(errText(r.data)).toContain("invalid_expires_at");
    }
  });

  it("serializes concurrent bans and keeps one consistent state", async () => {
    const u = await makeUser("race");
    const projectId = await makeProject(u, "Race");
    const key = await makeKey(u, projectId);
    await ingestUser(key, "u-race");

    const [a, b] = await Promise.all([
      rpc("set_user_ban", {
        p_project_id: projectId,
        p_external_id: "u-race",
        p_action: "ban",
        p_reason: "first",
      }, u.jwt),
      rpc("set_user_ban", {
        p_project_id: projectId,
        p_external_id: "u-race",
        p_action: "temp_ban",
        p_reason: "second",
        p_expires_at: new Date(Date.now() + 7200_000).toISOString(),
      }, u.jwt),
    ]);
    expect([200, 204]).toContain(a.status);
    expect([200, 204]).toContain(b.status);

    const mods = (await rest(
      `moderation_actions?project_id=eq.${projectId}&select=action&order=created_at`,
      { jwt: u.jwt },
    )).data as { action: string }[];
    expect(mods).toHaveLength(2);

    const status = await rpc("get_user_status", {
      p_prefix: key.prefix,
      p_secret: key.secret,
      p_external_id: "u-race",
    });
    expect(status.data).toMatchObject({ status: "banned", known: true });
  });

  it("set_user_note writes note + audit; RLS scopes reads to the org", async () => {
    const u = await makeUser("note");
    const outsider = await makeUser("outsider");
    const projectId = await makeProject(u, "Note");
    const key = await makeKey(u, projectId);
    await ingestUser(key, "u-note");

    const note = await rpc("set_user_note", {
      p_project_id: projectId,
      p_external_id: "u-note",
      p_note: "vip customer, watch closely",
    }, u.jwt);
    expect([200, 204]).toContain(note.status);

    const row = (await rest(
      `app_users?project_id=eq.${projectId}&select=notes`,
      { jwt: u.jwt },
    )).data as { notes: string }[];
    expect(row[0]!.notes).toBe("vip customer, watch closely");

    const audits = (await rest(
      `audit_logs?project_id=eq.${projectId}&action=eq.user.noted&select=action`,
      { jwt: u.jwt },
    )).data as unknown[];
    expect(audits).toHaveLength(1);

    // Cross-tenant and anon reads of app_users are denied/empty.
    const crossRead = await rest(
      `app_users?project_id=eq.${projectId}&select=id`,
      { jwt: outsider.jwt },
    );
    expect(crossRead.data).toEqual([]);
    const anonRead = await rest(
      `app_users?project_id=eq.${projectId}&select=id`,
    );
    expect(anonRead.status).toBeGreaterThanOrEqual(400);
    const anonMods = await rest(
      `moderation_actions?project_id=eq.${projectId}&select=id`,
    );
    expect(anonMods.status).toBeGreaterThanOrEqual(400);
  });
});

describe("HTTP API routes", () => {
  function req(path: string, key?: string, init?: RequestInit) {
    return new Request(`http://test.local${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  }

  it("GET status: unknown, banned, and invalid key", async () => {
    const u = await makeUser("api");
    const projectId = await makeProject(u, "Api");
    const key = await makeKey(u, projectId);
    await ingestUser(key, "u-api");
    await rpc("set_user_ban", {
      p_project_id: projectId,
      p_external_id: "u-api",
      p_action: "ban",
      p_reason: "api test",
    }, u.jwt);

    const banned = await statusGET(
      req(`/v1/users/u-api/status`, key.secret),
      { params: Promise.resolve({ externalId: "u-api" }) },
    );
    expect(banned.status).toBe(200);
    expect(banned.headers.get("cache-control")).toBe("no-store");
    expect(await banned.json()).toMatchObject({
      external_id: "u-api",
      status: "banned",
    });

    const unknown = await statusGET(
      req(`/v1/users/ghost/status`, key.secret),
      { params: Promise.resolve({ externalId: "ghost" }) },
    );
    expect(unknown.status).toBe(200);
    expect(await unknown.json()).toMatchObject({
      status: "active",
      known: false,
    });

    const badKey = await statusGET(
      req(`/v1/users/u-api/status`, `cau_${"b".repeat(43)}`),
      { params: Promise.resolve({ externalId: "u-api" }) },
    );
    expect(badKey.status).toBe(401);

    const noKey = await statusGET(
      req(`/v1/users/u-api/status`),
      { params: Promise.resolve({ externalId: "u-api" }) },
    );
    expect(noKey.status).toBe(401);
  });

  it("POST sync upserts and validates the body", async () => {
    const u = await makeUser("apisync");
    const projectId = await makeProject(u, "ApiSync");
    const key = await makeKey(u, projectId);

    const ok = await syncPOST(
      req("/v1/users/sync", key.secret, {
        method: "POST",
        body: JSON.stringify({ external_id: "u-sync", email: "s@x.test" }),
      }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      external_id: "u-sync",
      status: "active",
      known: true,
    });

    const bad = await syncPOST(
      req("/v1/users/sync", key.secret, {
        method: "POST",
        body: JSON.stringify({ email: "no-id" }),
      }),
    );
    expect(bad.status).toBe(400);
  });

  it("revoked key gets 401 on the status route", async () => {
    const u = await makeUser("revoked");
    const projectId = await makeProject(u, "Revoked");
    const key = await makeKey(u, projectId);
    await rpc("revoke_api_key", { p_key_id: key.id }, u.jwt);

    const res = await statusGET(
      req(`/v1/users/u/status`, key.secret),
      { params: Promise.resolve({ externalId: "u" }) },
    );
    expect(res.status).toBe(401);
  });

  it("status route has its own 600/key + 3000/prefix bucket", async () => {
    const u = await makeUser("rl");
    const projectId = await makeProject(u, "Rl");
    const key = await makeKey(u, projectId);

    // Bucket keys mirror authenticateApiKey: prefix bucket first, then key.
    const { createHash } = await import("node:crypto");
    const secretHash = createHash("sha256")
      .update(key.secret)
      .digest("hex")
      .slice(0, 24);
    const prefixBucket = `users-status:prefix:${key.prefix}`;
    const keyBucket = `users-status:key:${key.prefix}:${secretHash}`;

    // Seed both buckets at hits-1 so the next request lands exactly on
    // the limit boundary (window_start is set by the RPC itself).
    await rpc("rate_limit_hit", {
      p_key: prefixBucket,
      p_limit: 10000,
      p_window_seconds: 60,
    });
    await rpc("rate_limit_hit", {
      p_key: keyBucket,
      p_limit: 10000,
      p_window_seconds: 60,
    });
    dbQuery(
      `update public.rate_limit_buckets set hits = 2999 where bucket_key = '${prefixBucket}';
       update public.rate_limit_buckets set hits = 599 where bucket_key = '${keyBucket}';`,
    );

    // Request 1: prefix hit 3000 (allowed, <=3000), key hit 600 (allowed).
    const first = await statusGET(req(`/v1/users/u/status`, key.secret), {
      params: Promise.resolve({ externalId: "u" }),
    });
    expect(first.status).toBe(200);

    // Request 2: prefix hit 3001 -> 429 from the PREFIX bucket.
    const second = await statusGET(req(`/v1/users/u/status`, key.secret), {
      params: Promise.resolve({ externalId: "u" }),
    });
    expect(second.status).toBe(429);
    expect(Number(second.headers.get("retry-after"))).toBeGreaterThan(0);

    // Reset the prefix bucket, push the key bucket to its limit: the next
    // status call must 429 on the KEY bucket (600/min).
    dbQuery(
      `delete from public.rate_limit_buckets where bucket_key = '${prefixBucket}';
       update public.rate_limit_buckets set hits = 600 where bucket_key = '${keyBucket}';`,
    );
    const third = await statusGET(req(`/v1/users/u/status`, key.secret), {
      params: Promise.resolve({ externalId: "u" }),
    });
    expect(third.status).toBe(429);

    // users/sync uses the separate "users" bucket (60/600) — the saturated
    // users-status buckets must not affect it.
    const sync = await syncPOST(
      req("/v1/users/sync", key.secret, {
        method: "POST",
        body: JSON.stringify({ external_id: "u-sync-check" }),
      }),
    );
    expect(sync.status).toBe(200);
  });
});
