import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { FeedbackForm } from "./FeedbackForm";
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
  const [events, keys, rules, alerts, allAlerts] = await Promise.all([
    supabase
      .from("security_events")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id),
    supabase
      .from("api_keys")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id)
      .is("revoked_at", null)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`),
    supabase
      .from("detection_rules")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id)
      .eq("enabled", true),
    supabase
      .from("alerts")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id)
      .eq("status", "open"),
    supabase
      .from("alerts")
      .select("id", { count: "exact", head: true })
      .eq("project_id", project.id),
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

      <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Getting started">
          {(() => {
            const steps = [
              {
                done: (keys.count ?? 0) > 0,
                label: "Create an API key",
                href: `${base}/keys`,
                cta: "Open API keys",
              },
              {
                done: (events.count ?? 0) > 0,
                label: "Send your first security event",
                href: `${base}/events`,
                cta: "View events",
              },
              {
                done: (rules.count ?? 0) > 0,
                label: "Create a detection rule",
                href: `${base}/rules`,
                cta: "Open rules",
              },
              {
                done: (allAlerts.count ?? 0) > 0,
                label: "See your first alert",
                href: `${base}/alerts`,
                cta: "Open alerts",
              },
            ];
            const doneCount = steps.filter((s) => s.done).length;
            return (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-muted">
                  {doneCount === steps.length
                    ? "Your pipeline is live — events are flowing and alerts are being generated."
                    : `${doneCount} of ${steps.length} steps complete.`}
                </p>
                <ol className="flex flex-col gap-2">
                  {steps.map((s) => (
                    <li key={s.label} className="flex items-center gap-3 text-sm">
                      <span
                        aria-hidden="true"
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                          s.done
                            ? "border-ok/50 bg-ok/10 text-ok"
                            : "border-line text-muted"
                        }`}
                      >
                        {s.done ? (
                          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                            <path d="M1.5 5.5 4 8 8.5 2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        ) : null}
                      </span>
                      <span className={s.done ? "text-muted line-through" : "text-fg"}>
                        {s.label}
                      </span>
                      {!s.done && (
                        <Link href={s.href} className="ml-auto text-[13px] text-accent hover:underline">
                          {s.cta}
                        </Link>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            );
          })()}
        </Card>

        <Card title="Beta feedback">
          <p className="mb-3 text-sm text-muted">
            Found a bug, false positive or missing feature? Tell us — it shapes
            what we build next.
          </p>
          <FeedbackForm projectId={project.id} />
        </Card>
      </div>
    </div>
  );
}
