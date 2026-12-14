import "server-only";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AlertStatus = "open" | "acknowledged" | "resolved";

export interface Alert {
  id: string;
  project_id: string;
  rule_id: string | null;
  event_id: string | null;
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  status: AlertStatus;
  metadata: Record<string, unknown>;
  created_at: string;
  resolved_at: string | null;
}

const ALERT_COLUMNS =
  "id,project_id,rule_id,event_id,severity,title,message,status,metadata,created_at,resolved_at";

export async function listProjectAlerts(
  projectId: string,
  limit = 50,
): Promise<Alert[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("alerts")
    .select(ALERT_COLUMNS)
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200));
  if (error) throw new Error(`listProjectAlerts failed: ${error.message}`);
  return (data ?? []) as Alert[];
}

export async function getAlert(alertId: string): Promise<Alert | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("alerts")
    .select(ALERT_COLUMNS)
    .eq("id", alertId)
    .maybeSingle();
  if (error) throw new Error(`getAlert failed: ${error.message}`);
  return (data as Alert | null) ?? null;
}

export async function setAlertStatus(
  alertId: string,
  status: AlertStatus,
): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_alert_status", {
    p_alert_id: alertId,
    p_status: status,
  });
  if (error) throw new Error(`setAlertStatus failed: ${error.message}`);
}
