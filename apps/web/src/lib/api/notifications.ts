import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface WebhookSummary {
  id: string;
  url: string;
  events: string[];
  enabled: boolean;
  created_at: string;
}

export interface NotificationPrefs {
  email_enabled: boolean;
  min_severity: string;
}

export interface DeliverySummary {
  id: string;
  channel: string;
  status: string;
  attempts: number;
  last_error: string | null;
  response_code: number | null;
  created_at: string;
  alert_id: string | null;
}

export interface ProjectSettings {
  retention_days: number;
}

// Secret is intentionally never selected — it is write-only after creation.
export async function listWebhooks(projectId: string): Promise<WebhookSummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("webhooks")
    .select("id,url,events,enabled,created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  return (data ?? []) as WebhookSummary[];
}

export async function listNotificationPrefs(
  projectId: string,
): Promise<NotificationPrefs> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("notification_preferences")
    .select("email_enabled,min_severity")
    .eq("project_id", projectId)
    .maybeSingle();
  return data ?? { email_enabled: false, min_severity: "warning" };
}

export async function listDeliveries(projectId: string): Promise<DeliverySummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("notification_deliveries")
    .select("id,channel,status,attempts,last_error,response_code,created_at,alert_id")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []) as DeliverySummary[];
}

export async function getProjectSettings(
  projectId: string,
): Promise<ProjectSettings> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("projects")
    .select("retention_days")
    .eq("id", projectId)
    .single();
  return { retention_days: data?.retention_days ?? 90 };
}

export async function getMyNotificationPref(
  projectId: string,
): Promise<NotificationPrefs> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("user_notification_preferences")
    .select("email_enabled,min_severity")
    .eq("project_id", projectId)
    .maybeSingle();
  return data ?? { email_enabled: true, min_severity: "warning" };
}
