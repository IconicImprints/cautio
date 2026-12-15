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

// Email confirmations are currently disabled in Supabase config, so a
// successful signUp returns a session and we go straight to onboarding.
// If confirmations are re-enabled (see supabase/config.toml), signUp
// returns no session and this action should redirect to /verify-email
// again — that page and /auth/confirm are kept dormant for that purpose.
const DUPLICATE_MESSAGE =
  "We couldn't create that account. If you already have one, log in.";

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

  try {
    const supabase = await createSupabaseServerClient();
    const origin = await appOrigin();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${origin}/auth/confirm` },
    });

    if (error) {
      // With confirmations disabled Supabase reveals existing emails via
      // "User already registered". Map every auth failure to one neutral
      // message so the form never confirms whether an account exists.
      const code = (error as { code?: string }).code ?? "";
      const msg = error.message ?? "";
      if (
        code === "user_already_exists" ||
        /already (been )?registered|already exists/i.test(msg)
      ) {
        return { status: "error", message: DUPLICATE_MESSAGE };
      }
      return { status: "error", message: DUPLICATE_MESSAGE };
    }

    if (data.session) {
      redirect("/onboarding");
    }

    // No session: confirmations are enabled again (or Supabase chose not
    // to issue one). Fall back to the dormant verify-email flow.
    await setPendingEmail(email);
    redirect("/verify-email");
  } catch (e) {
    // redirect() throws NEXT_REDIRECT — let it through.
    if (e && typeof e === "object" && "digest" in e) throw e;
    return { status: "error", message: DUPLICATE_MESSAGE };
  }
}
