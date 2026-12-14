import "server-only";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  SITE_URL: z.url().default("https://cautio-web.vercel.app"),
  SITE_INDEXABLE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  DESIGN_PAGE_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    // Report variable NAMES only — never values.
    const names = [
      ...new Set(result.error.issues.map((issue) => String(issue.path[0]))),
    ].sort();
    throw new Error(
      `Invalid environment configuration: ${names.join(", ")}`,
    );
  }
  return result.data;
}

export const env: Env = new Proxy({} as Env, {
  get(_target, prop) {
    cached ??= loadEnv();
    return cached[prop as keyof Env];
  },
});
