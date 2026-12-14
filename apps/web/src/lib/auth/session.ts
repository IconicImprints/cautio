import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { sanitizeNext } from "./safe-redirect";

export interface CurrentUser {
  id: string;
  email: string;
}

/**
 * Validates the session against the Auth server via auth.getUser().
 * Never use the unvalidated session getter for authorization.
 * Wrapped in React cache() so repeated calls in one render are free.
 */
export const getCurrentUser = cache(
  async (): Promise<CurrentUser | null> => {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) return null;
    return { id: user.id, email: user.email ?? "" };
  },
);

export async function requireUser(
  next?: string,
): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    const target = sanitizeNext(next);
    redirect(
      `/login?next=${encodeURIComponent(target === "/app" ? "/app" : target)}`,
    );
  }
  return user;
}
