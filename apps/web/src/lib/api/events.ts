import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAnonClient } from "@/lib/supabase/anon";
import type { Json } from "@/lib/supabase/database.types";
import type { IngestEventInput } from "./events-schema";

export interface SecurityEvent {
  id: string;
  project_id: string;
  api_key_id: string | null;
  type: string;
  severity: string;
  occurred_at: string;
  received_at: string;
  source: Record<string, unknown>;
  payload: Record<string, unknown>;
  status: string;
  created_at: string;
}

export interface IngestResult {
  /** Event id, or null when the dedupe_key already exists. */
  eventId: string | null;
  /** True when the API key itself is invalid/revoked/expired. */
  unauthorized: boolean;
}

/**
 * Ingests one security event on behalf of an API-key caller. Attribution
 * (org/project/key) is resolved inside public.ingest_event — never trust
 * client-supplied ids.
 */
export async function ingestEvent(
  prefix: string,
  secret: string,
  input: IngestEventInput,
): Promise<IngestResult> {
  const supabase = createSupabaseAnonClient();
  const { data, error } = await supabase.rpc("ingest_event", {
    p_prefix: prefix,
    p_secret: secret,
    p_type: input.type,
    p_severity: input.severity,
    p_payload: input.payload as Json,
    p_source: input.source as Json,
    p_dedupe_key: input.dedupe_key,
    p_occurred_at: input.occurred_at,
  });
  if (error) throw new Error(`ingestEvent failed: ${error.message}`);
  if (data !== null) return { eventId: data as string, unauthorized: false };

  // Null means invalid key OR duplicate dedupe_key. Distinguish with a
  // second validation call — only on this cold path.
  const check = await supabase.rpc("validate_api_key", {
    p_prefix: prefix,
    p_secret: secret,
  });
  if (check.error) throw new Error(`ingestEvent failed: ${check.error.message}`);
  const valid = Array.isArray(check.data) && check.data.length > 0;
  return { eventId: null, unauthorized: !valid };
}

/**
 * Lists recent events for a project. RLS restricts rows to the caller's
 * org, so a foreign project id simply yields an empty list.
 */
export async function listProjectEvents(
  projectId: string,
  limit = 50,
): Promise<SecurityEvent[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("security_events")
    .select(
      "id,project_id,api_key_id,type,severity,occurred_at,received_at,source,payload,status,created_at",
    )
    .eq("project_id", projectId)
    .order("occurred_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200));
  if (error) throw new Error(`listProjectEvents failed: ${error.message}`);
  return (data ?? []) as SecurityEvent[];
}
