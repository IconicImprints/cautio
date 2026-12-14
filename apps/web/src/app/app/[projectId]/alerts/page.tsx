import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, SeverityDot } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/States";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { listProjectAlerts } from "@/lib/api/alerts";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Alerts",
  robots: { index: false, follow: false },
};

const SEV_TONE = { info: "info", warning: "warning", critical: "critical" } as const;
const STATUS_TONE = {
  open: "critical",
  acknowledged: "warning",
  resolved: "success",
} as const;

function fmt(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function AlertsPage({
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

  const alerts = await listProjectAlerts(project.id);
  const base = `/app/${project.id}/alerts`;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Alerts</h1>
      <p className="mt-1 text-sm text-muted">
        Alerts raised by detection rules for this project.
      </p>

      <div className="mt-6">
        {alerts.length === 0 ? (
          <EmptyState
            title="No alerts"
            description="Alerts appear here when a detection rule matches an event. Alert generation is not enabled yet — this list fills in automatically once it is."
          />
        ) : (
          <Card title="Alerts">
            <Table caption="Alerts">
              <THead>
                <tr>
                  <TH>Severity</TH>
                  <TH>Title</TH>
                  <TH>Status</TH>
                  <TH>Created</TH>
                </tr>
              </THead>
              <TBody>
                {alerts.map((a) => (
                  <TR key={a.id}>
                    <TD>
                      <span className="inline-flex items-center gap-2">
                        <SeverityDot
                          tone={SEV_TONE[a.severity] ?? "neutral"}
                          label={a.severity}
                        />
                        <span className="text-[13px]">{a.severity}</span>
                      </span>
                    </TD>
                    <TD>
                      <Link
                        href={`${base}/${a.id}`}
                        className="text-fg hover:text-accent"
                      >
                        {a.title}
                      </Link>
                    </TD>
                    <TD>
                      <Badge tone={STATUS_TONE[a.status] ?? "neutral"}>
                        {a.status}
                      </Badge>
                    </TD>
                    <TD className="text-muted">{fmt(a.created_at)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        )}
      </div>
    </div>
  );
}
