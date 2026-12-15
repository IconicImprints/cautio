"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createApiKey, revokeApiKey } from "@/lib/api/keys";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { uuidSchema } from "@/lib/auth/schemas";
import {
  fieldErrorsFromZod,
} from "@/lib/auth/form-state";

const EXPIRY_DAYS: Record<string, number> = {
  "30d": 30,
  "90d": 90,
  "365d": 365,
};

const createKeySchema = z.object({
  project_id: uuidSchema,
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(["ingest", "read"])).min(1),
  expires_in: z.enum(["never", "30d", "90d", "365d"]).default("never"),
});

export interface CreateKeyResult {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  /** Present only on success — the one-time secret. Never persisted. */
  secret?: string;
  prefix?: string;
}

export async function createApiKeyAction(
  _prev: CreateKeyResult,
  formData: FormData,
): Promise<CreateKeyResult> {
  await requireUser();

  const rawScopes = formData.getAll("scopes").map(String);
  const parsed = createKeySchema.safeParse({
    project_id: formData.get("project_id"),
    name: formData.get("name"),
    scopes: rawScopes.length ? rawScopes : ["ingest"],
    expires_in: formData.get("expires_in") || "never",
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }

  try {
    const days = EXPIRY_DAYS[parsed.data.expires_in];
    const expiresAt = days
      ? new Date(Date.now() + days * 86_400_000).toISOString()
      : undefined;
    const key = await createApiKey(
      parsed.data.project_id,
      parsed.data.name,
      parsed.data.scopes,
      expiresAt,
    );
    revalidatePath(`/app/${parsed.data.project_id}/keys`);
    return {
      status: "success",
      secret: key.secret,
      prefix: key.prefix,
      message: "Key created. Copy the secret now — it will not be shown again.",
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    const friendly = msg.includes("not_org_member")
      ? "You do not have access to this project."
      : msg.includes("project_not_found")
        ? "Project not found."
        : msg.includes("invalid_scope")
          ? "Choose at least one valid scope."
          : msg.includes("invalid_key_name")
            ? "Key name must be 1-80 characters."
            : "Could not create the key. Please try again.";
    return { status: "error", message: friendly };
  }
}

/**
 * Real check used by the one-time "Test it" panel: has this project
 * received at least one event? Polled client-side every few seconds.
 */
export async function projectHasEventsAction(
  projectId: string,
): Promise<{ status: "error" | "success"; hasEvents?: boolean }> {
  await requireUser();
  if (!uuidSchema.safeParse(projectId).success) {
    return { status: "error" };
  }
  try {
    const supabase = await createSupabaseServerClient();
    const { count, error } = await supabase
      .from("security_events")
      .select("id", { count: "exact", head: true })
      .eq("project_id", projectId);
    if (error) return { status: "error" };
    return { status: "success", hasEvents: (count ?? 0) > 0 };
  } catch {
    return { status: "error" };
  }
}

export async function revokeApiKeyAction(
  keyId: string,
  projectId: string,
): Promise<{ status: "error" | "success"; message?: string }> {
  await requireUser();
  if (!uuidSchema.safeParse(keyId).success || !uuidSchema.safeParse(projectId).success) {
    return { status: "error", message: "Invalid request." };
  }
  try {
    await revokeApiKey(keyId);
    revalidatePath(`/app/${projectId}/keys`);
    return { status: "success" };
  } catch {
    return { status: "error", message: "Could not revoke the key." };
  }
}
