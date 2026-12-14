import "server-only";

import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";

export interface DetectionRule {
  id: string;
  project_id: string | null;
  name: string;
  type: string;
  config: Record<string, unknown>;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

const RULE_COLUMNS = "id,project_id,name,type,config,enabled,created_at,updated_at";

// Mirrors public.detection_rule_input_valid — the RPC stays authoritative.
export const ruleInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(120),
  config: z.record(z.string(), z.unknown()).default({}),
  enabled: z.boolean().default(true),
});

export type RuleInput = z.infer<typeof ruleInputSchema>;

export async function listDetectionRules(
  projectId: string,
): Promise<DetectionRule[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("detection_rules")
    .select(RULE_COLUMNS)
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listDetectionRules failed: ${error.message}`);
  return (data ?? []) as DetectionRule[];
}

export async function createDetectionRule(
  projectId: string,
  input: RuleInput,
): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_detection_rule", {
    p_project_id: projectId,
    p_name: input.name,
    p_type: input.type,
    p_config: input.config as Json,
    p_enabled: input.enabled,
  });
  if (error) throw new Error(`createDetectionRule failed: ${error.message}`);
  return data as string;
}

export async function updateDetectionRule(
  ruleId: string,
  input: RuleInput,
): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_detection_rule", {
    p_rule_id: ruleId,
    p_name: input.name,
    p_type: input.type,
    p_config: input.config as Json,
    p_enabled: input.enabled,
  });
  if (error) throw new Error(`updateDetectionRule failed: ${error.message}`);
}

export async function deleteDetectionRule(ruleId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("delete_detection_rule", {
    p_rule_id: ruleId,
  });
  if (error) throw new Error(`deleteDetectionRule failed: ${error.message}`);
}
