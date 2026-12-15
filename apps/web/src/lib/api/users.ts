import "server-only";

import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import { IngestRpcError } from "./events";

export interface UserStatus {
  external_id: string;
  status: "active" | "banned";
  banned_until: string | null;
  reason: string | null;
  known: boolean;
}

export interface UserStatusResult {
  status: UserStatus | null;
  /** True when the API key itself is invalid/revoked/expired. */
  unauthorized: boolean;
}

/**
 * GET /v1/users/{external_id}/status for an API-key caller. Returns null
 * status + unauthorized=true for an invalid key; insufficient_scope is
 * raised as IngestRpcError like ingest_event.
 */
export async function getUserStatus(
  prefix: string,
  secret: string,
  externalId: string,
): Promise<UserStatusResult> {
  const supabase = createSupabaseAnonClient();
  const { data, error } = await supabase.rpc("get_user_status", {
    p_prefix: prefix,
    p_secret: secret,
    p_external_id: externalId,
  });
  if (error) throw new IngestRpcError(error.message ?? "status lookup failed");
  if (data === null) {
    // Null means invalid key. Confirm with a validation call (cold path).
    const check = await supabase.rpc("validate_api_key", {
      p_prefix: prefix,
      p_secret: secret,
    });
    if (check.error) throw new Error(`getUserStatus failed: ${check.error.message}`);
    const valid = Array.isArray(check.data) && check.data.length > 0;
    return { status: null, unauthorized: !valid };
  }
  return { status: data as unknown as UserStatus, unauthorized: false };
}

/**
 * POST /v1/users/sync for an API-key caller. Upserts the user and returns
 * the same status object as the status endpoint.
 */
export async function syncAppUser(
  prefix: string,
  secret: string,
  externalId: string,
  email: string | null,
): Promise<UserStatusResult> {
  const supabase = createSupabaseAnonClient();
  const { data, error } = await supabase.rpc("sync_app_user", {
    p_prefix: prefix,
    p_secret: secret,
    p_external_id: externalId,
    p_email: email ?? undefined,
  });
  if (error) throw new IngestRpcError(error.message ?? "user sync failed");
  if (data === null) {
    const check = await supabase.rpc("validate_api_key", {
      p_prefix: prefix,
      p_secret: secret,
    });
    if (check.error) throw new Error(`syncAppUser failed: ${check.error.message}`);
    const valid = Array.isArray(check.data) && check.data.length > 0;
    return { status: null, unauthorized: !valid };
  }
  return { status: data as unknown as UserStatus, unauthorized: false };
}

