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

const ALERT_PAGE_SIZE = 20;

export default async function AlertsPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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

  const sp = await searchParams;
  const rawPage = Array.isArray(sp.page) ? sp.page[0] : sp.page;
  const page = Math.min(Math.max(parseInt(rawPage ?? "1", 10) || 1, 1), 10_000);
  const statusFilter = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const status = ["open", "acknowledged", "resolved"].includes(statusFilter ?? "")
    ? (statusFilter as "open" | "acknowledged" | "resolved")
    : undefined;

  let query = supabase
    .from("alerts")
    .select(
      "id,project_id,rule_id,event_id,severity,title,message,status,metadata,created_at,resolved_at",
      { count: "exact" },
    )
    .eq("project_id", project.id)
    .order("created_at", { ascending: false });
  if (status) query = query.eq("status", status);
  const { data: alertRows, count } = await query.range(
    (page - 1) * ALERT_PAGE_SIZE,
    page * ALERT_PAGE_SIZE - 1,
  );
  const alerts = (alertRows ?? []) as Awaited<ReturnType<typeof listProjectAlerts>>;
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / ALERT_PAGE_SIZE));
  const base = `/app/${project.id}/alerts`;
  const pageHref = (p: number) => {
    const q = new URLSearchParams();
    if (status) q.set("status", status);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Alerts</h1>
      <p className="mt-1 text-sm text-muted">
        Alerts raised by detection rules for this project.
      </p>

      <div className="mt-6">
        <form method="get" action={base} className="mb-4 flex items-end gap-3">
          <div>
            <label htmlFor="status" className="text-[13px] text-muted">
              Status
            </label>
            <select
              id="status"
              name="status"
              defaultValue={status ?? ""}
              className="mt-1.5 h-9 rounded-md border border-line bg-base px-3 text-sm text-fg"
            >
              <option value="">All</option>
              <option value="open">Open</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
          <button
            type="submit"
            className="flex h-9 items-center rounded-full border border-line-strong px-4 text-sm text-fg hover:border-fg/50"
          >
            Filter
          </button>
        </form>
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
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-muted">
                {total} alert{total === 1 ? "" : "s"}
                {pages > 1 ? ` · page ${page} of ${pages}` : ""}
              </p>
              {pages > 1 && (
                <nav aria-label="Alerts pagination" className="flex gap-2">
                  {page > 1 && (
                    <Link href={pageHref(page - 1)} className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg hover:border-fg/50">
                      Previous
                    </Link>
                  )}
                  {page < pages && (
                    <Link href={pageHref(page + 1)} className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg hover:border-fg/50">
                      Next
                    </Link>
                  )}
                </nav>
              )}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
