import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, SeverityDot } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getAlert } from "@/lib/api/alerts";
import { AlertStatusButtons } from "../AlertStatusButtons";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Alert",
  robots: { index: false, follow: false },
};

const SEV_TONE = { info: "info", warning: "warning", critical: "critical" } as const;
const STATUS_TONE = {
  open: "critical",
  acknowledged: "warning",
  resolved: "success",
} as const;

export default async function AlertDetailPage({
  params,
}: {
  params: Promise<{ projectId: string; alertId: string }>;
}) {
  const { projectId, alertId } = await params;
  if (
    !uuidSchema.safeParse(projectId).success ||
    !uuidSchema.safeParse(alertId).success
  ) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) notFound();

  const alert = await getAlert(alertId);
  if (!alert || alert.project_id !== project.id) notFound();

  const fmt = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString("en-US", {
          dateStyle: "medium",
          timeStyle: "medium",
        })
      : "—";

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link
        href={`/app/${project.id}/alerts`}
        className="text-[13px] text-accent hover:text-fg"
      >
        ← Back to alerts
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-medium text-fg">{alert.title}</h1>
        <Badge tone={SEV_TONE[alert.severity] ?? "neutral"}>
          <SeverityDot tone={SEV_TONE[alert.severity] ?? "neutral"} />
          {alert.severity}
        </Badge>
        <Badge tone={STATUS_TONE[alert.status] ?? "neutral"}>{alert.status}</Badge>
      </div>

      <Card className="mt-6" title="Alert">
        <div className="flex flex-col gap-4">
          {alert.message && (
            <p className="text-sm text-fg">{alert.message}</p>
          )}
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-[13px] text-muted">Created</dt>
              <dd className="mt-1 text-sm text-fg">{fmt(alert.created_at)}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Resolved</dt>
              <dd className="mt-1 text-sm text-fg">{fmt(alert.resolved_at)}</dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Related event</dt>
              <dd className="mt-1">
                {alert.event_id ? (
                  <Link
                    href={`/app/${project.id}/events/${alert.event_id}`}
                    className="font-mono text-[13px] text-accent hover:text-fg"
                  >
                    {alert.event_id}
                  </Link>
                ) : (
                  <span className="text-sm text-muted">—</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] text-muted">Rule</dt>
              <dd className="mt-1 font-mono text-[13px] text-fg">
                {alert.rule_id ?? "—"}
              </dd>
            </div>
          </dl>
          <AlertStatusButtons
            alertId={alert.id}
            projectId={project.id}
            status={alert.status}
          />
        </div>
      </Card>

      {Object.keys(alert.metadata).length > 0 && (
        <Card className="mt-6" title="Metadata">
          <pre className="overflow-x-auto font-mono text-[12px] text-fg">
            {JSON.stringify(alert.metadata, null, 2)}
          </pre>
        </Card>
      )}
    </div>
  );
}
