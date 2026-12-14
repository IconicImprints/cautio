import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RulesManager } from "./RulesManager";
import { listDetectionRules } from "@/lib/api/rules";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Detection rules",
  robots: { index: false, follow: false },
};

export default async function RulesPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  if (!uuidSchema.safeParse(projectId).success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) notFound();

  const rules = await listDetectionRules(project.id);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Detection rules</h1>
      <p className="mt-1 text-sm text-muted">
        Rules describe the patterns Cautio watches for in this project&apos;s
        events. Config is stored as inert JSON — it is never executed.
      </p>
      <div className="mt-6">
        <RulesManager projectId={project.id} rules={rules} />
      </div>
    </div>
  );
}
