import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Projects",
  robots: { index: false, follow: false },
};

export default async function AppIndexPage() {
  await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data: projects } = await supabase
    .from("projects")
    .select("id")
    .order("created_at", { ascending: true })
    .limit(1);

  if (projects && projects.length > 0) {
    redirect(`/app/${projects[0]!.id}`);
  }
  redirect("/onboarding");
}
