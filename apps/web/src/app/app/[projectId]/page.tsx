import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/auth/schemas";

export const instant = false;

export const metadata: Metadata = {
  title: "Project",
  robots: { index: false, follow: false },
};

const ENV_TONES = {
  production: "critical",
  staging: "warning",
  development: "info",
} as const;

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const user = await requireUser();
  const { projectId } = await params;
  if (!uuidSchema.safeParse(projectId).success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name, environment, created_at")
    .eq("id", projectId)
    .maybeSingle();

  // Not found OR another tenant's project — identical 404, no existence leak.
  if (!project) notFound();

  const created = new Date(project.created_at).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  return (
    <AppShell
      navItems={[{ label: "Overview", href: `/app/${project.id}` }]}
      projectSwitcher={
        <p className="truncate px-1 text-sm font-medium text-fg">
          {project.name}
        </p>
      }
      accountMenu={
        <div className="flex items-center gap-3">
          <span className="hidden max-w-40 truncate text-[13px] text-dim sm:inline">
            {user.email}
          </span>
          <SignOutButton />
        </div>
      }
    >
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-medium text-fg">{project.name}</h1>
          <Badge
            tone={
              ENV_TONES[project.environment as keyof typeof ENV_TONES] ??
              "neutral"
            }
          >
            {project.environment}
          </Badge>
        </div>
        <p className="mt-1 text-sm text-muted">Created {created}</p>

        <div className="mt-8">
          <Card title="Project status">
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium text-fg">
                Waiting for first event
              </p>
              <p className="text-sm text-muted">
                This project cannot receive events yet. API keys arrive in an
                upcoming release.
              </p>
            </div>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
