"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appOrigin } from "@/lib/auth/origin";
import { forgotPasswordSchema } from "@/lib/auth/schemas";
import {
  fieldErrorsFromZod,
  type FormState,
} from "@/lib/auth/form-state";

const NEUTRAL_MESSAGE =
  "If an account exists for that email, we've sent a reset link.";

export async function forgotPasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Enter a valid email address.",
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const origin = await appOrigin();
    await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${origin}/auth/confirm`,
    });
  } catch {
    // Neutral outcome regardless — never reveal account existence.
  }

  return { status: "success", message: NEUTRAL_MESSAGE };
}
