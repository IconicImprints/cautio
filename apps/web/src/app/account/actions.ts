"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { friendlyRpcError } from "@/lib/auth/rpc-errors";

export async function deleteMyAccountAction(): Promise<{
  status: "error" | "success";
  message?: string;
}> {
  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    return { status: "error", message: friendlyRpcError(error.message) };
  }
  // The auth user is gone; clear any residual session cookie best-effort,
  // then send the user to the landing page.
  try {
    await supabase.auth.signOut();
  } catch {
    // session is already invalid server-side
  }
  void user;
  redirect("/");
}
