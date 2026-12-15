import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/States";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { listProjectAuditLogs } from "@/lib/api/app-users";
import { uuidSchema } from "@/lib/auth/schemas";
import { requireUser } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Audit log",
  robots: { index: false, follow: false },
};

const PAGE_SIZE = 50;

function fmt(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function shortId(id: string | null): string {
  return id ? `${id.slice(0, 8)}…` : "—";
}

export default async function AuditLogPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  if (!uuidSchema.safeParse(projectId).success) notFound();

  const user = await requireUser();
  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .maybeSingle();
  if (!project) notFound();

  const sp = await searchParams;
  const page = Math.max(1, Number.parseInt(String(sp.page ?? "1"), 10) || 1);
  const action = typeof sp.action === "string" ? sp.action : undefined;
  const q = typeof sp.q === "string" ? sp.q : undefined;

  const { logs, total } = await listProjectAuditLogs(project.id, {
    action,
    q,
    offset: (page - 1) * PAGE_SIZE,
    limit: PAGE_SIZE,
  });
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const base = `/app/${project.id}/audit`;
  const pageHref = (p: number) => {
    const s = new URLSearchParams();
    if (action) s.set("action", action);
    if (q) s.set("q", q);
    if (p > 1) s.set("page", String(p));
    const str = s.toString();
    return str ? `${base}?${str}` : base;
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Audit log</h1>
      <p className="mt-1 text-sm text-muted">
        Sensitive actions in this project, newest first.
      </p>

      <Card className="mt-6" title="Filters">
        <form method="get" action={base} className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-56">
            <label htmlFor="action" className="text-[13px] text-muted">
              Action
            </label>
            <input
              id="action"
              name="action"
              type="text"
              defaultValue={action ?? ""}
              maxLength={120}
              placeholder="e.g. user.banned"
              className="mt-1.5 h-9 w-full rounded-md border border-line bg-base px-3 text-sm text-fg placeholder:text-dim"
            />
          </div>
          <div className="w-full sm:w-64">
            <label htmlFor="q" className="text-[13px] text-muted">
              Search
            </label>
            <input
              id="q"
              name="q"
              type="text"
              defaultValue={q ?? ""}
              maxLength={200}
              placeholder="Action or resource type"
              className="mt-1.5 h-9 w-full rounded-md border border-line bg-base px-3 text-sm text-fg placeholder:text-dim"
            />
          </div>
          <Button type="submit" variant="secondary" size="sm">
            Filter
          </Button>
          {(action || q) && (
            <Link href={base} className="text-[13px] text-accent hover:text-fg">
              Clear filters
            </Link>
          )}
        </form>
      </Card>

      <div className="mt-6">
        {logs.length === 0 ? (
          <EmptyState
            title={action || q ? "No matching entries" : "No audit entries yet"}
            description={
              action || q
                ? "Try a different action or search."
                : "Sensitive actions like bans, key changes and project edits appear here."
            }
          />
        ) : (
          <>
            <Table caption="Audit log">
              <THead>
                <tr>
                  <TH>Time</TH>
                  <TH>Actor</TH>
                  <TH>Action</TH>
                  <TH>Target</TH>
                </tr>
              </THead>
              <TBody>
                {logs.map((l) => (
                  <TR key={l.id}>
                    <TD className="whitespace-nowrap text-muted">
                      {fmt(l.created_at)}
                    </TD>
                    <TD className="text-muted">
                      {l.actor_id === user.id ? "You" : shortId(l.actor_id)}
                    </TD>
                    <TD>
                      <Badge tone="neutral">{l.action}</Badge>
                    </TD>
                    <TD className="text-muted">
                      {l.resource_type}
                      {l.resource_id ? ` · ${shortId(l.resource_id)}` : ""}
                      {Object.keys(l.details).length > 0 && (
                        <span
                          className="ml-2 font-mono text-[12px] text-dim"
                          title={JSON.stringify(l.details)}
                        >
                          {JSON.stringify(l.details).slice(0, 80)}
                          {JSON.stringify(l.details).length > 80 ? "…" : ""}
                        </span>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[13px] text-muted">
                {total} entr{total === 1 ? "y" : "ies"}
                {pages > 1 ? ` · page ${page} of ${pages}` : ""}
              </p>
              {pages > 1 && (
                <nav aria-label="Audit log pagination" className="flex gap-2">
                  {page > 1 && (
                    <Link
                      href={pageHref(page - 1)}
                      className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg hover:border-fg/50 hover:bg-raised"
                    >
                      Previous
                    </Link>
                  )}
                  {page < pages && (
                    <Link
                      href={pageHref(page + 1)}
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
