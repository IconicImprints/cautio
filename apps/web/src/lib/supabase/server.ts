import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "./database.types";
import { publicEnv } from "@/lib/env.public";

/**
 * Supabase client for server components, server actions and route handlers.
 * A new client is created per call — never share across requests.
 * Session refresh cookies are written back through the cookie store.
 */
export async function createSupabaseServerClient() {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } =
    publicEnv();
  const cookieStore = await cookies();
  const isProd = process.env.NODE_ENV === "production";

  return createServerClient<Database>(
    NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookieOptions: {
        secure: isProd,
        sameSite: "lax",
      },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Called from a Server Component render — cookies can only be
            // written from Server Actions / Route Handlers. The proxy.ts
            // refresh bridge covers session refresh for page loads.
          }
        },
      },
    },
  );
}
