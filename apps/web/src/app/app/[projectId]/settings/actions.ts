"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { projectNameSchema, uuidSchema } from "@/lib/auth/schemas";
import { friendlyRpcError } from "@/lib/auth/rpc-errors";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { FormState } from "@/lib/auth/form-state";

export async function renameProjectAction(
  projectId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireUser();
  if (!uuidSchema.safeParse(projectId).success) {
    return { status: "error", message: "Invalid request." };
  }
  const parsed = projectNameSchema.safeParse(formData.get("name"));
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "Invalid project name.",
    };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("rename_project", {
    p_project_id: projectId,
    p_name: parsed.data,
  });
  if (error) {
    return { status: "error", message: friendlyRpcError(error.message) };
  }
  revalidatePath(`/app/${projectId}`);
  revalidatePath(`/app/${projectId}/settings`);
  return { status: "success", message: "Project renamed." };
}

export async function deleteProjectAction(
  projectId: string,
): Promise<{ status: "error" | "success"; message?: string }> {
  await requireUser();
  if (!uuidSchema.safeParse(projectId).success) {
    return { status: "error", message: "Invalid request." };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("delete_project", {
    p_project_id: projectId,
  });
  if (error) {
    return { status: "error", message: friendlyRpcError(error.message) };
  }
  redirect("/app");
}
