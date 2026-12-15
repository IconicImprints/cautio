import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const webRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const repoRoot = path.resolve(webRoot, "..", "..");
const SUPABASE_BIN =
  process.platform === "win32" ? "supabase.cmd" : "supabase";
// .cmd shims require a shell on Windows.
const SPAWN_OPTS = {
  cwd: repoRoot,
  encoding: "utf8" as const,
  stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"],
  shell: process.platform === "win32",
};

function envLocal(): Record<string, string> {
  const file = path.join(webRoot, ".env.local");
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
}

const env = envLocal();
export const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL!;
export const PUBLISHABLE_KEY = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
export const PROJECT_REF = new URL(SUPABASE_URL).hostname.split(".")[0]!;

if (!SUPABASE_URL || !PUBLISHABLE_KEY || !PROJECT_REF) {
  throw new Error("apps/web/.env.local is missing Supabase variables");
}

/**
 * Fetches the legacy service_role JWT at runtime into memory only.
 * Never written to disk, never logged.
 */
let cachedServiceKey: string | undefined;
export function serviceKey(): string {
  if (cachedServiceKey) return cachedServiceKey;
  const out = execFileSync(
    SUPABASE_BIN,
    ["projects", "api-keys", "--project-ref", PROJECT_REF, "-o", "json"],
    SPAWN_OPTS,
  );
  const keys = JSON.parse(out) as { name: string; api_key: string }[];
  const svc = keys.find((k) => k.name === "service_role");
  if (!svc) throw new Error("service_role key not found");
  cachedServiceKey = svc.api_key;
  return svc.api_key;
}

export interface RestOptions {
  /** JWT for the Authorization header; defaults to the publishable key (anon). */
  jwt?: string;
  method?: string;
  body?: unknown;
  prefer?: string;
}

export async function rest(
  table: string,
  opts: RestOptions = {},
): Promise<{ status: number; data: unknown }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}`, {
    method: opts.method ?? "GET",
    headers: {
      apikey: PUBLISHABLE_KEY,
      Authorization: `Bearer ${opts.jwt ?? PUBLISHABLE_KEY}`,
      "Content-Type": "application/json",
      ...(opts.prefer ? { Prefer: opts.prefer } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* keep raw text */
  }
  return { status: res.status, data };
}

export async function rpc(
  fn: string,
  args: Record<string, unknown>,
  jwt?: string,
): Promise<{ status: number; data: unknown }> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: PUBLISHABLE_KEY,
      Authorization: `Bearer ${jwt ?? PUBLISHABLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data: unknown = text;
  try {
    data = JSON.parse(text);
  } catch {
    /* keep raw text */
  }
  return { status: res.status, data };
}

export async function adminCreateUser(
  email: string,
  password: string,
  emailConfirm: boolean,
): Promise<{ id: string }> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: serviceKey(),
      Authorization: `Bearer ${serviceKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      password,
      email_confirm: emailConfirm,
    }),
  });
  const data = (await res.json()) as { id?: string; msg?: string };
  if (!res.ok || !data.id) {
    throw new Error(`adminCreateUser failed: ${res.status} ${data.msg ?? ""}`);
  }
  return { id: data.id };
}

export async function adminDeleteUser(id: string): Promise<void> {
  await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: {
      apikey: serviceKey(),
      Authorization: `Bearer ${serviceKey()}`,
    },
  });
}

/**
 * Removes test users AND their organizations. Orgs are deleted first
 * (cascading members/projects/etc.) via the service role while the
 * org_members rows still exist to find them; deleting the auth user
 * first would orphan the org. Also sweeps any zero-member orgs the
 * users belonged to, so a partially-failed run cannot leak "My
 * workspace" shells.
 */
export async function cleanupTestUsers(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  const svc = {
    apikey: serviceKey(),
    Authorization: `Bearer ${serviceKey()}`,
    "Content-Type": "application/json",
  };
  const ids = userIds.map((id) => `"${id}"`).join(",");
  const members = await fetch(
    `${SUPABASE_URL}/rest/v1/org_members?user_id=in.(${ids})&select=org_id`,
    { headers: svc },
  );
  const rows = (await members.json()) as { org_id: string }[];
  const orgIds = [...new Set(rows.map((r) => r.org_id))];
  if (orgIds.length > 0) {
    await fetch(
      `${SUPABASE_URL}/rest/v1/organizations?id=in.(${orgIds.map((o) => `"${o}"`).join(",")})`,
      { method: "DELETE", headers: svc },
    );
  }
  // Sweep recently-created zero-member orgs: covers orgs whose member
  // rows were already cascade-deleted by an earlier partial cleanup.
  // Restricted to the last 6h so pre-existing empty orgs are untouched.
  dbQuery(
    `delete from public.organizations o
     where not exists (select 1 from public.org_members m where m.org_id = o.id)
       and o.created_at > now() - interval '6 hours'`,
  );
  for (const id of userIds) {
    await adminDeleteUser(id).catch(() => {});
  }
}

export async function signIn(
  email: string,
  password: string,
): Promise<string> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: PUBLISHABLE_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json()) as {
    access_token?: string;
    error_description?: string;
    msg?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(
      `signIn failed: ${res.status} ${data.error_description ?? data.msg ?? ""}`,
    );
  }
  return data.access_token;
}

/**
 * Marks a user's email as unconfirmed directly in auth.users. Used to test
 * the email_not_confirmed guard: every token-minting verify flow confirms
 * the email, so the only way to hold a valid JWT for an unconfirmed user is
 * to confirm first, sign in, then clear the column.
 */
export function unconfirmEmail(userId: string): void {
  dbQuery(
    `update auth.users set email_confirmed_at = null where id = '${userId}'`,
  );
}

/** Runs a SQL query against the linked DB via the Supabase CLI. */
export function dbQuery(sql: string): unknown[] {
  const dir = mkdtempSync(path.join(tmpdir(), "rls-query-"));
  const file = path.join(dir, "query.sql");
  writeFileSync(file, sql);
  const out = execFileSync(
    SUPABASE_BIN,
    ["db", "query", "--linked", "--output-format", "json", "-f", file],
    SPAWN_OPTS,
  );
  // Output is a JSON object with a "rows" array plus a warning string.
  const parsed = JSON.parse(out) as { rows?: unknown[] } & Record<
    string,
    unknown
  >;
  if (Array.isArray(parsed.rows)) return parsed.rows;
  // Fallback: the payload may itself be the array.
  const arr = Object.values(parsed).find(Array.isArray);
  return (arr as unknown[]) ?? [];
}

export function uniqueEmail(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `rlstest+${prefix}-${rand}@example.invalid`;
}
