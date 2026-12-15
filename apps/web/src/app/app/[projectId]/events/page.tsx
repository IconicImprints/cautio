import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, SeverityDot } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/States";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { listProjectEvents } from "@/lib/api/events";
import {
  eventUserId,
  findAppUsersByExternalIds,
} from "@/lib/api/app-users";
import {
  EVENT_SEVERITIES,
  EVENT_PAGE_SIZE,
  pageCount,
  parseEventQuery,
} from "@/lib/api/event-query";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Events",
  robots: { index: false, follow: false },
};

const SEV_TONE = {
  info: "info",
  warning: "warning",
  critical: "critical",
} as const;

const STATUS_TONE = {
  pending: "neutral",
  processed: "success",
  failed: "critical",
} as const;

function fmt(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function EventsPage({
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

  const q = parseEventQuery(await searchParams);
  const { events, total } = await listProjectEvents(project.id, {
    severity: q.severity,
    type: q.type,
    offset: q.offset,
    limit: q.pageSize,
  });
  const userIds = events
    .map((e) => eventUserId(e.payload))
    .filter((v): v is string => v !== null);
  const appUsers = await findAppUsersByExternalIds(project.id, userIds);
  const pages = pageCount(total, EVENT_PAGE_SIZE);
  const base = `/app/${project.id}/events`;

  const pageHref = (page: number) => {
    const sp = new URLSearchParams();
    if (q.severity) sp.set("severity", q.severity);
    if (q.type) sp.set("type", q.type);
    if (page > 1) sp.set("page", String(page));
    const s = sp.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Events</h1>
      <p className="mt-1 text-sm text-muted">
        Security events ingested for this project.
      </p>

      <Card className="mt-6" title="Filters">
        <form method="get" action={base} className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-44">
            <label htmlFor="severity" className="text-[13px] text-muted">
              Severity
            </label>
            <select
              id="severity"
              name="severity"
              defaultValue={q.severity ?? ""}
              className="mt-1.5 h-9 w-full rounded-md border border-line bg-base px-3 text-sm text-fg"
            >
              <option value="">All severities</option>
              {EVENT_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="w-full sm:w-64">
            <label htmlFor="type" className="text-[13px] text-muted">
              Event type
            </label>
            <input
              id="type"
              name="type"
              type="text"
              defaultValue={q.type ?? ""}
              maxLength={120}
              placeholder="e.g. auth.login_failed"
              className="mt-1.5 h-9 w-full rounded-md border border-line bg-base px-3 text-sm text-fg placeholder:text-dim"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm">
            Filter
          </Button>
          {(q.severity || q.type) && (
            <Link
              href={base}
              className="text-[13px] text-accent hover:text-fg"
            >
              Clear filters
            </Link>
          )}
        </form>
      </Card>

      <div className="mt-6">
        {events.length === 0 ? (
          <EmptyState
            title={q.severity || q.type ? "No matching events" : "No events yet"}
            description={
              q.severity || q.type
                ? "Try a different severity or event type."
                : "Events appear here once your application sends them with an API key."
            }
            action={
              !q.severity && !q.type ? (
                <Button href={`/app/${project.id}/keys`} variant="secondary" size="sm">
                  Create an API key
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table caption="Security events">
              <THead>
                <tr>
                  <TH>Severity</TH>
                  <TH>Type</TH>
                  <TH>User</TH>
                  <TH>Occurred</TH>
                  <TH>Status</TH>
                </tr>
              </THead>
              <TBody>
                {events.map((e) => (
                  <TR key={e.id}>
                    <TD>
                      <span className="inline-flex items-center gap-2">
                        <SeverityDot
                          tone={SEV_TONE[e.severity as keyof typeof SEV_TONE] ?? "neutral"}
                          label={e.severity}
                        />
                        <span className="text-[13px]">{e.severity}</span>
                      </span>
                    </TD>
                    <TD>
                      <Link
                        href={`${base}/${e.id}`}
                        className="font-mono text-[13px] text-fg hover:text-accent"
                      >
                        {e.type}
                      </Link>
                    </TD>
                    <TD>
                      {(() => {
                        const uid = eventUserId(e.payload);
                        const u = uid ? appUsers.get(uid) : undefined;
                        return u ? (
                          <Link
                            href={`/app/${project.id}/users/${u.id}`}
                            className="text-fg hover:text-accent"
                          >
                            {u.email ?? u.external_id}
                          </Link>
                        ) : uid ? (
                          <span className="font-mono text-[12px] text-muted">
                            {uid}
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        );
                      })()}
                    </TD>
                    <TD className="text-muted">{fmt(e.occurred_at)}</TD>
                    <TD>
                      <Badge tone={STATUS_TONE[e.status as keyof typeof STATUS_TONE] ?? "neutral"}>
                        {e.status}
                      </Badge>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-muted">
                {total} event{total === 1 ? "" : "s"}
                {pages > 1 ? ` · page ${q.page} of ${pages}` : ""}
              </p>
              {pages > 1 && (
                <nav aria-label="Events pagination" className="flex gap-2">
                  {q.page > 1 && (
                    <Link
                      href={pageHref(q.page - 1)}
                      className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg hover:border-fg/50 hover:bg-raised"
                    >
                      Previous
                    </Link>
                  )}
                  {q.page < pages && (
                    <Link
                      href={pageHref(q.page + 1)}
                      className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg hover:border-fg/50 hover:bg-raised"
                    >
                      Next
                    </Link>
                  )}
                </nav>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
