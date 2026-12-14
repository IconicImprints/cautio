"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { onboardingSchema } from "@/lib/auth/schemas";
import { friendlyRpcError } from "@/lib/auth/rpc-errors";
import {
  fieldErrorsFromZod,
  type FormState,
} from "@/lib/auth/form-state";

export async function createProjectAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireUser();

  const parsed = onboardingSchema.safeParse({
    name: formData.get("name"),
    environment: formData.get("environment"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_project", {
    p_name: parsed.data.name,
    p_environment: parsed.data.environment,
  });

  if (error) {
    const msg = error.message ?? "";
    if (msg.includes("email_not_confirmed")) {
      redirect("/verify-email");
    }
    return { status: "error", message: friendlyRpcError(msg) };
  }

  redirect(`/app/${data}`);
}
