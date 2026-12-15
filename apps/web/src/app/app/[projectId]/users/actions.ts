"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth/session";
import { uuidSchema } from "@/lib/auth/schemas";
import { friendlyRpcError } from "@/lib/auth/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ModerateResult = { status: "error" | "success"; message?: string };

const ACTIONS = new Set(["ban", "temp_ban", "unban"]);

export async function moderateUserAction(
  projectId: string,
  externalId: string,
  action: string,
  reason: string | null,
  expiresAt: string | null,
): Promise<ModerateResult> {
  await requireUser();
  if (
    !uuidSchema.safeParse(projectId).success ||
    typeof externalId !== "string" ||
    externalId.trim().length < 1 ||
    externalId.length > 200 ||
    !ACTIONS.has(action)
  ) {
    return { status: "error", message: "Invalid request." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_user_ban", {
    p_project_id: projectId,
    p_external_id: externalId,
    p_action: action,
    p_reason: reason ?? undefined,
    p_expires_at: expiresAt ?? undefined,
  });
  if (error) {
    return { status: "error", message: friendlyRpcError(error.message) };
  }
  revalidatePath(`/app/${projectId}/users`);
  revalidatePath(`/app/${projectId}/audit`);
  return { status: "success" };
}

export async function setUserNoteAction(
  projectId: string,
  externalId: string,
  note: string,
): Promise<ModerateResult> {
  await requireUser();
  if (
    !uuidSchema.safeParse(projectId).success ||
    typeof externalId !== "string" ||
    externalId.trim().length < 1 ||
    externalId.length > 200 ||
    typeof note !== "string"
  ) {
    return { status: "error", message: "Invalid request." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_user_note", {
    p_project_id: projectId,
    p_external_id: externalId,
    p_note: note,
  });
  if (error) {
    return { status: "error", message: friendlyRpcError(error.message) };
  }
  revalidatePath(`/app/${projectId}/users`);
  revalidatePath(`/app/${projectId}/audit`);
  return { status: "success", message: "Note saved." };
}
