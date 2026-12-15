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

/** RPC failure with the Postgres message preserved for error mapping. */
export class IngestRpcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IngestRpcError";
  }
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
  if (error) throw new IngestRpcError(error.message ?? "ingest failed");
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

export async function getEvent(eventId: string): Promise<SecurityEvent | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("security_events")
    .select(
      "id,project_id,api_key_id,type,severity,occurred_at,received_at,source,payload,status,created_at",
    )
    .eq("id", eventId)
    .maybeSingle();
  if (error) throw new Error(`getEvent failed: ${error.message}`);
  return (data as SecurityEvent | null) ?? null;
}

export interface EventPage {
  events: SecurityEvent[];
  total: number;
}

export async function listProjectEvents(
  projectId: string,
  opts: { severity?: string; type?: string; offset?: number; limit?: number } = {},
): Promise<EventPage> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("security_events")
    .select(
      "id,project_id,api_key_id,type,severity,occurred_at,received_at,source,payload,status,created_at",
      { count: "exact" },
    )
    .eq("project_id", projectId)
    .order("occurred_at", { ascending: false });
  if (opts.severity) query = query.eq("severity", opts.severity);
  if (opts.type) query = query.eq("type", opts.type);
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 200);
  const { data, error, count } = await query.range(
    opts.offset ?? 0,
    (opts.offset ?? 0) + limit - 1,
  );
  if (error) throw new Error(`listProjectEvents failed: ${error.message}`);
  return {
    events: (data ?? []) as SecurityEvent[],
    total: count ?? 0,
  };
}
