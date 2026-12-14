"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeNext } from "@/lib/auth/safe-redirect";
import type { EmailOtpType } from "@supabase/supabase-js";
import type { FormState } from "@/lib/auth/form-state";

const ALLOWED_TYPES = new Set<EmailOtpType>(["signup", "recovery"]);

export async function confirmAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const tokenHash = formData.get("token_hash");
  const type = formData.get("type");
  const nextRaw = formData.get("next");
  const next = sanitizeNext(typeof nextRaw === "string" ? nextRaw : null);

  if (
    typeof tokenHash !== "string" ||
    tokenHash.length === 0 ||
    typeof type !== "string" ||
    !ALLOWED_TYPES.has(type as EmailOtpType)
  ) {
    redirect("/auth/error");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: type as EmailOtpType,
  });

  if (error) {
    // Never log token_hash or the raw error detail.
    redirect("/auth/error");
  }

  if (type === "recovery") {
    redirect("/reset-password");
  }
  // signup confirmation -> onboarding; `next` is sanitized but the spec
  // fixes the destination.
  void next;
  redirect("/onboarding");
}
