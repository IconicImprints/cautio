import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SettingsManager } from "./SettingsManager";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Settings",
  robots: { index: false, follow: false },
};

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  if (!uuidSchema.safeParse(projectId).success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name, environment, created_at")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) notFound();

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Settings</h1>
      <p className="mt-1 text-sm text-muted">
        Project name, environment and danger zone for {project.name}.
      </p>
      <div className="mt-6">
        <SettingsManager
          projectId={project.id}
          name={project.name}
          environment={project.environment}
          createdAt={project.created_at}
        />
      </div>
    </div>
  );
}
