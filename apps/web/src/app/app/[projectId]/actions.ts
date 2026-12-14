"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  fieldErrorsFromZod,
  type FormState,
} from "@/lib/auth/form-state";
import { friendlyRpcError } from "@/lib/auth/rpc-errors";

const feedbackSchema = z.object({
  kind: z.enum(["bug", "false_positive", "feature", "integration", "other"]),
  message: z.string().trim().min(1, "Tell us a little more.").max(4000),
});

export async function submitFeedbackAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireUser();

  const parsed = feedbackSchema.safeParse({
    kind: formData.get("kind"),
    message: formData.get("message"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }

  const projectId = String(formData.get("project_id") ?? "");
  const page = String(formData.get("page") ?? "").slice(0, 200) || undefined;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("submit_beta_feedback", {
    p_kind: parsed.data.kind,
    p_message: parsed.data.message,
    p_project_id: projectId || undefined,
    p_page: page ?? undefined,
  });

  if (error) {
    return { status: "error", message: friendlyRpcError(error.message) };
  }
  return { status: "success", message: "Thanks — your feedback was recorded." };
}
