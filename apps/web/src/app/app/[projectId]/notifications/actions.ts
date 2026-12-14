"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { uuidSchema } from "@/lib/auth/schemas";
import { fieldErrorsFromZod } from "@/lib/auth/form-state";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAllowedWebhookUrl } from "@/lib/notifications/webhook-url";

const webhookSchema = z.object({
  project_id: uuidSchema,
  url: z
    .string()
    .trim()
    .min(8)
    .max(2048)
    .refine(isAllowedWebhookUrl, "URL must be a public http(s) endpoint."),
});

export interface WebhookResult {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  /** One-time signing secret — never shown again. */
  secret?: string;
}

export async function createWebhookAction(
  _prev: WebhookResult,
  formData: FormData,
): Promise<WebhookResult> {
  await requireUser();
  const parsed = webhookSchema.safeParse({
    project_id: formData.get("project_id"),
    url: formData.get("url"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_webhook", {
    p_project_id: parsed.data.project_id,
    p_url: parsed.data.url,
    p_events: ["alert.created"],
  });
  if (error) {
    return {
      status: "error",
      message: error.message.includes("project_not_found")
        ? "Project not found."
        : "Could not create the webhook.",
    };
  }
  revalidatePath(`/app/${parsed.data.project_id}/notifications`);
  const row = data as { id: string; secret: string };
  return {
    status: "success",
    secret: row.secret,
    message: "Webhook created. Copy the signing secret now — it will not be shown again.",
  };
}

export async function updateWebhookAction(input: {
  webhookId: string;
  projectId: string;
  url?: string;
  enabled?: boolean;
}): Promise<{ status: "error" | "success"; message?: string }> {
  await requireUser();
  if (!uuidSchema.safeParse(input.webhookId).success) {
    return { status: "error", message: "Invalid request." };
  }
  const supabase = await createSupabaseServerClient();
  if (input.url !== undefined && !isAllowedWebhookUrl(input.url)) {
    return { status: "error", message: "URL must be a public http(s) endpoint." };
  }
  const { error } = await supabase.rpc("update_webhook", {
    p_webhook_id: input.webhookId,
    p_url: input.url,
    p_events: undefined,
    p_enabled: input.enabled,
  });
  if (error) return { status: "error", message: "Could not update the webhook." };
  revalidatePath(`/app/${input.projectId}/notifications`);
  return { status: "success" };
}

export async function deleteWebhookAction(
  webhookId: string,
  projectId: string,
): Promise<{ status: "error" | "success"; message?: string }> {
  await requireUser();
  if (!uuidSchema.safeParse(webhookId).success) {
    return { status: "error", message: "Invalid request." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("delete_webhook", { p_webhook_id: webhookId });
  if (error) return { status: "error", message: "Could not delete the webhook." };
  revalidatePath(`/app/${projectId}/notifications`);
  return { status: "success" };
}

export async function rotateWebhookSecretAction(
  webhookId: string,
  projectId: string,
): Promise<{ status: "error" | "success"; message?: string; secret?: string }> {
  await requireUser();
  if (!uuidSchema.safeParse(webhookId).success) {
    return { status: "error", message: "Invalid request." };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("rotate_webhook_secret", {
    p_webhook_id: webhookId,
  });
  if (error) return { status: "error", message: "Could not rotate the secret." };
  revalidatePath(`/app/${projectId}/notifications`);
  return { status: "success", secret: data as string };
}

const prefsSchema = z.object({
  project_id: uuidSchema,
  email_enabled: z.boolean(),
  min_severity: z.enum(["info", "warning", "critical"]),
  retention_days: z.coerce.number().int().min(7).max(3650),
});

export async function saveNotificationPrefsAction(
  _prev: { status: string; message?: string },
  formData: FormData,
): Promise<{ status: string; message?: string }> {
  await requireUser();
  const parsed = prefsSchema.safeParse({
    project_id: formData.get("project_id"),
    email_enabled: formData.get("email_enabled") === "on",
    min_severity: formData.get("min_severity"),
    retention_days: formData.get("retention_days"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Please fix the highlighted fields." };
  }
  const supabase = await createSupabaseServerClient();
  const { error: prefErr } = await supabase.rpc("set_notification_preferences", {
    p_project_id: parsed.data.project_id,
    p_email_enabled: parsed.data.email_enabled,
    p_min_severity: parsed.data.min_severity,
  });
  if (prefErr) return { status: "error", message: "Could not save preferences." };
  const { error: retErr } = await supabase.rpc("set_project_retention", {
    p_project_id: parsed.data.project_id,
    p_retention_days: parsed.data.retention_days,
  });
  if (retErr) return { status: "error", message: "Could not save retention setting." };
  revalidatePath(`/app/${parsed.data.project_id}/notifications`);
  return { status: "success", message: "Settings saved." };
}

export async function purgeEventsDryRunAction(
  projectId: string,
): Promise<{ status: "error" | "success"; message?: string; affected?: number }> {
  await requireUser();
  if (!uuidSchema.safeParse(projectId).success) {
    return { status: "error", message: "Invalid request." };
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("purge_project_events", {
    p_project_id: projectId,
    p_dry_run: true,
    p_limit: 500,
  });
  if (error) return { status: "error", message: "Dry run failed." };
  const row = data as { affected: number; cutoff: string };
  return {
    status: "success",
    affected: row.affected,
    message: `Dry run: ${row.affected} event(s) older than ${row.cutoff.slice(0, 10)} would be deleted.`,
  };
}

const myPrefSchema = z.object({
  project_id: uuidSchema,
  email_enabled: z.boolean(),
  min_severity: z.enum(["info", "warning", "critical"]),
});

export async function setMyNotificationPrefAction(
  _prev: { status: string; message?: string },
  formData: FormData,
): Promise<{ status: string; message?: string }> {
  await requireUser();
  const parsed = myPrefSchema.safeParse({
    project_id: formData.get("project_id"),
    email_enabled: formData.get("email_enabled") === "on",
    min_severity: formData.get("min_severity"),
  });
  if (!parsed.success) return { status: "error", message: "Invalid input." };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_user_notification_pref", {
    p_project_id: parsed.data.project_id,
    p_email_enabled: parsed.data.email_enabled,
    p_min_severity: parsed.data.min_severity,
  });
  if (error) return { status: "error", message: "Could not save your preference." };
  revalidatePath(`/app/${parsed.data.project_id}/notifications`);
  return { status: "success", message: "Your preference was saved." };
}
