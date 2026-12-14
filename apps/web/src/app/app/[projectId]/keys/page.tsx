import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { KeysManager } from "./KeysManager";
import { listApiKeys } from "@/lib/api/keys";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "API keys",
  robots: { index: false, follow: false },
};

export default async function KeysPage({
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

  const keys = await listApiKeys(project.id);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">API keys</h1>
      <p className="mt-1 text-sm text-muted">
        Keys authenticate your application when sending events to{" "}
        <code className="font-mono text-[13px]">POST /v1/events</code>. The
        secret is shown once at creation — only its hash is stored.
      </p>
      <div className="mt-6">
        <KeysManager projectId={project.id} keys={keys} />
      </div>
    </div>
  );
}
