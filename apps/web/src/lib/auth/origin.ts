import "server-only";

import { headers } from "next/headers";
import { env } from "@/lib/env";

const VERCEL_PREVIEW = /^[a-z0-9-]+-[a-z0-9-]+-moulikadeb2012-5789s-projects\.vercel\.app$/;

/**
 * Origin used for emailRedirectTo links. In production always SITE_URL.
 * In development/preview, the request host is used only when it is localhost
 * or the team's *.vercel.app preview pattern; anything else falls back to
 * SITE_URL. Supabase additionally validates against its redirect allowlist.
 */
export async function appOrigin(): Promise<string> {
  if (process.env.NODE_ENV === "production") {
    return env.SITE_URL;
  }
  const host = (await headers()).get("host");
  if (host) {
    const hostname = host.split(":")[0] ?? "";
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      VERCEL_PREVIEW.test(hostname)
    ) {
      const proto = (await headers()).get("x-forwarded-proto") ?? "http";
      return `${proto}://${host}`;
    }
  }
  return env.SITE_URL;
}
