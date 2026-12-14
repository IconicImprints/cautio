"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getPendingEmail } from "@/lib/auth/pending-email";
import type { FormState } from "@/lib/auth/form-state";

export async function resendAction(): Promise<FormState> {
  // Email comes from the httpOnly cookie, never from the client.
  const email = await getPendingEmail();
  if (email) {
    try {
      const supabase = await createSupabaseServerClient();
      await supabase.auth.resend({ type: "signup", email });
    } catch {
      // Supabase max_frequency (60s) is the real limit; stay neutral.
    }
  }
  return {
    status: "success",
    message: "If the address is eligible, a new verification email is on its way.",
  };
}
