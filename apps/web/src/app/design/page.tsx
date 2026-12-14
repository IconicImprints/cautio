import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { env } from "@/lib/env";
import { Showcase } from "./showcase";

// Blocking route: the env gate must be evaluated per request.
export const instant = false;

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

export default async function DesignPage() {
  // Dynamic so the env flag is evaluated per request.
  await connection();
  if (env.NODE_ENV === "production" && !env.DESIGN_PAGE_ENABLED) {
    notFound();
  }
  return <Showcase />;
}
