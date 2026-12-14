"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeNext } from "@/lib/auth/safe-redirect";
import { loginSchema } from "@/lib/auth/schemas";
import {
  fieldErrorsFromZod,
  type FormState,
} from "@/lib/auth/form-state";

const GENERIC_ERROR = "Invalid email or password.";

export async function loginAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  // Neutral resend path: same outcome whether or not the account exists.
  if (formData.get("intent") === "resend") {
    const email = formData.get("email");
    if (typeof email === "string" && email.includes("@")) {
      try {
        const supabase = await createSupabaseServerClient();
        await supabase.auth.resend({
          type: "signup",
          email: email.trim().toLowerCase(),
        });
      } catch {
        // Neutral outcome regardless.
      }
    }
    return {
      status: "success",
      message: "If an account needs verification, a new email is on its way.",
    };
  }

  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: GENERIC_ERROR,
      fieldErrors: fieldErrorsFromZod(parsed.error.issues),
    };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  // Every failure — wrong password, unknown email, unverified email — shows
  // the same generic message. Never reveal whether an account exists.
  if (error) {
    return { status: "error", message: GENERIC_ERROR };
  }

  const nextRaw = formData.get("next");
  const next = sanitizeNext(typeof nextRaw === "string" ? nextRaw : null);
  redirect(next);
}
