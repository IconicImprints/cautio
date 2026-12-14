import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface ApiKeySummary {
  id: string;
  project_id: string;
  name: string;
  prefix: string;
  scopes: string[];
  created_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
}

export interface CreatedApiKey extends ApiKeySummary {
  /** Full secret — returned exactly once, never stored or logged. */
  secret: string;
}

const KEY_COLUMNS =
  "id,project_id,name,prefix,scopes,created_at,expires_at,revoked_at,last_used_at";

export async function listApiKeys(
  projectId: string,
): Promise<ApiKeySummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("api_keys")
    .select(KEY_COLUMNS)
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listApiKeys failed: ${error.message}`);
  return data ?? [];
}

/**
 * Creates a key via the security-definer RPC. The caller's org membership
 * is enforced inside the function; the secret is returned once and is
 * never persisted or logged here.
 */
export async function createApiKey(
  projectId: string,
  name: string,
  scopes: string[] = ["ingest"],
  expiresAt?: string,
): Promise<CreatedApiKey> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_api_key", {
    p_project_id: projectId,
    p_name: name,
    p_scopes: scopes,
    p_expires_at: expiresAt,
  });
  if (error) throw new Error(`createApiKey failed: ${error.message}`);
  return data as unknown as CreatedApiKey;
}

export async function revokeApiKey(keyId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("revoke_api_key", {
    p_key_id: keyId,
  });
  if (error) throw new Error(`revokeApiKey failed: ${error.message}`);
}
