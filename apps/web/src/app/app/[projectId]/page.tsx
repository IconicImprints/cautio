import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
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
  const { projectId } = await params;
  if (!uuidSchema.safeParse(projectId).success) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name, environment, created_at, last_event_at")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) notFound();

  const base = `/app/${project.id}`;
  const [events, keys, alerts] = await Promise.all([
    supabase
      .from("security_events")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id),
    supabase
      .from("api_keys")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id)
      .is("revoked_at", null),
    supabase
      .from("alerts")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id)
      .eq("status", "open"),
  ]);

  const created = new Date(project.created_at).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const stats = [
    { label: "Events received", value: events.count ?? 0, href: `${base}/events` },
    { label: "Active API keys", value: keys.count ?? 0, href: `${base}/keys` },
    { label: "Open alerts", value: alerts.count ?? 0, href: `${base}/alerts` },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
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

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <Link
            key={s.label}
            href={s.href}
            className="rounded-lg border border-line bg-panel px-5 py-4 transition-colors duration-150 hover:border-line-strong"
          >
            <p className="text-2xl font-medium text-fg">{s.value}</p>
            <p className="mt-1 text-[13px] text-muted">{s.label}</p>
          </Link>
        ))}
      </div>

      <div className="mt-8">
        <Card title="Getting started">
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted">
              {project.last_event_at
                ? "Events are flowing into this project."
                : "No events yet. Create an API key and send your first security event to get started."}
            </p>
            <div>
              <Button href={`${base}/keys`} variant="secondary" size="sm">
                Manage API keys
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
