"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { appOrigin } from "@/lib/auth/origin";
import { setPendingEmail } from "@/lib/auth/pending-email";
import { signupSchema } from "@/lib/auth/schemas";
import {
  fieldErrorsFromZod,
  type FormState,
} from "@/lib/auth/form-state";

const NEUTRAL_NEXT = "/verify-email";

export async function signupAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = signupSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }
  const { email, password } = parsed.data;

  // Always finish with the same neutral outcome — whether the email is new,
  // already registered, or Supabase returns a distinguishing error such as
  // "User already registered". Never reveal account existence.
  try {
    const supabase = await createSupabaseServerClient();
    const origin = await appOrigin();
    await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${origin}/auth/confirm` },
    });
  } catch {
    // Swallowed on purpose: enumeration-safe neutral outcome.
  }

  await setPendingEmail(email);
  redirect(NEUTRAL_NEXT);
}
