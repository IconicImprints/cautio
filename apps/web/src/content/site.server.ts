import { env } from "@/lib/env";

// Server-only site settings derived from validated env vars.
// Kept separate from content/site.ts because client components import that
// module and must not pull in the server-only env module.
export const siteServer = {
  // Canonical origin. Override with SITE_URL at deploy time.
  url: env.SITE_URL,
  indexable: env.SITE_INDEXABLE,
} as const;
