import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export type AppUser = Database["public"]["Tables"]["app_users"]["Row"];
export type ModerationAction =
  Database["public"]["Tables"]["moderation_actions"]["Row"];
export type AuditLog = Database["public"]["Tables"]["audit_logs"]["Row"];
export type SecurityEvent = Database["public"]["Tables"]["security_events"]["Row"];

/** Effective ban state: expired temp bans read as active. */
export function isEffectivelyBanned(u: {
  status: string;
  banned_until: string | null;
}): boolean {
  return (
    u.status === "banned" &&
    (u.banned_until === null || new Date(u.banned_until).getTime() > Date.now())
  );
}

/** Extract the external user id from an event payload (same keys the
 * ingest upsert honors). */
export function eventUserId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const user = p.user && typeof p.user === "object"
    ? (p.user as Record<string, unknown>)
    : null;
  const v = p.user_id ?? p.userId ?? user?.id;
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length >= 1 && t.length <= 200 ? t : null;
}

export async function expireProjectUserBans(projectId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.rpc("expire_app_user_bans", { p_project_id: projectId });
}

export interface AppUserPage {
  users: AppUser[];
  nextCursor: string | null;
}

const USER_PAGE_SIZE = 50;

/** Keyset pagination on (last_seen desc, id desc). */
export async function listAppUsers(
  projectId: string,
  opts: { q?: string; status?: string; cursor?: string } = {},
): Promise<AppUserPage> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("app_users")
    .select("*")
    .eq("project_id", projectId)
    .order("last_seen", { ascending: false })
    .order("id", { ascending: false })
    .limit(USER_PAGE_SIZE + 1);

  const q = opts.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    query = query.or(
      `external_id.ilike.${like},email.ilike.${like}`,
    );
  }
  if (opts.status === "active" || opts.status === "banned") {
    query = query.eq("status", opts.status);
  }
  if (opts.cursor) {
    const [ts, id] = opts.cursor.split("|");
    if (ts && id) {
      query = query.or(
        `last_seen.lt.${ts},and(last_seen.eq.${ts},id.lt.${id})`,
      );
    }
  }

  const { data, error } = await query;
  if (error) throw new Error(`listAppUsers failed: ${error.message}`);
  const rows = (data ?? []) as AppUser[];
  const users = rows.slice(0, USER_PAGE_SIZE);
  const last = users[users.length - 1];
  const nextCursor =
    rows.length > USER_PAGE_SIZE && last
      ? `${last.last_seen}|${last.id}`
      : null;
  return { users, nextCursor };
}

export async function getAppUser(
  projectId: string,
  userId: string,
): Promise<AppUser | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("app_users")
    .select("*")
    .eq("project_id", projectId)
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`getAppUser failed: ${error.message}`);
  return (data as AppUser | null) ?? null;
}

/** Quote a value for a PostgREST or()/in() logic tree (external ids are
 * arbitrary text — commas/parens/quotes must not break the query). */
function pgOrValue(v: string): string {
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Batch-resolve external ids to app_users rows for the project. */
export async function findAppUsersByExternalIds(
  projectId: string,
  externalIds: string[],
): Promise<Map<string, AppUser>> {
  const map = new Map<string, AppUser>();
  const ids = [...new Set(externalIds.filter(Boolean))].slice(0, 200);
  if (ids.length === 0) return map;
  const supabase = await createSupabaseServerClient();
  // Chunked or() of quoted eq clauses — .in() cannot quote values.
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const { data, error } = await supabase
      .from("app_users")
      .select("*")
      .eq("project_id", projectId)
      .or(chunk.map((id) => `external_id.eq.${pgOrValue(id)}`).join(","));
    if (error) throw new Error(`findAppUsersByExternalIds failed: ${error.message}`);
    for (const u of (data ?? []) as AppUser[]) map.set(u.external_id, u);
  }
  return map;
}

export async function findAppUserByExternalId(
  projectId: string,
  externalId: string,
): Promise<AppUser | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("app_users")
    .select("*")
    .eq("project_id", projectId)
    .eq("external_id", externalId)
    .maybeSingle();
  if (error) throw new Error(`findAppUser failed: ${error.message}`);
  return (data as AppUser | null) ?? null;
}

export async function listUserModeration(
  projectId: string,
  appUserId: string,
): Promise<ModerationAction[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("moderation_actions")
    .select("*")
    .eq("project_id", projectId)
    .eq("app_user_id", appUserId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(`listUserModeration failed: ${error.message}`);
  return (data ?? []) as ModerationAction[];
}

export async function listUserEvents(
  projectId: string,
  externalId: string,
  limit = 50,
): Promise<SecurityEvent[]> {
  const supabase = await createSupabaseServerClient();
  const v = pgOrValue(externalId);
  const { data, error } = await supabase
    .from("security_events")
    .select("*")
    .eq("project_id", projectId)
    .or(
      `payload->>user_id.eq.${v},payload->>userId.eq.${v},payload->user->>id.eq.${v}`,
    )
    .order("occurred_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`listUserEvents failed: ${error.message}`);
  return (data ?? []) as SecurityEvent[];
}

export interface AuditLogPage {
  logs: AuditLog[];
  total: number;
}

export async function listProjectAuditLogs(
  projectId: string,
  opts: { action?: string; q?: string; offset?: number; limit?: number } = {},
): Promise<AuditLogPage> {
  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("org_id")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) return { logs: [], total: 0 };

  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const offset = opts.offset ?? 0;
  let query = supabase
    .from("audit_logs")
    .select("*", { count: "exact" })
    .or(
      `project_id.eq.${projectId},and(project_id.is.null,org_id.eq.${project.org_id})`,
    )
    .order("created_at", { ascending: false });
  if (opts.action) query = query.eq("action", opts.action);
  const q = opts.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    query = query.or(
      `action.ilike.${like},resource_type.ilike.${like}`,
    );
  }
  const { data, error, count } = await query.range(offset, offset + limit - 1);
  if (error) throw new Error(`listProjectAuditLogs failed: ${error.message}`);
  return { logs: (data ?? []) as AuditLog[], total: count ?? 0 };
}
