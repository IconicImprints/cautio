import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { OnboardingForm } from "@/components/auth/OnboardingForm";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Create your first project",
  robots: { index: false, follow: false },
};

export default async function OnboardingPage() {
  await requireUser();

  // Users who already have a project go straight to the app.
  const supabase = await createSupabaseServerClient();
  const { data: projects } = await supabase
    .from("projects")
    .select("id")
    .order("created_at", { ascending: true })
    .limit(1);
  if (projects && projects.length > 0) {
    redirect("/app");
  }

  return (
    <AuthShell
      title="Create your first project"
      subtitle="A project is where your events and API keys will live."
    >
      <OnboardingForm />
    </AuthShell>
  );
}
