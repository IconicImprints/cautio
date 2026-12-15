import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/States";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import {
  expireProjectUserBans,
  isEffectivelyBanned,
  listAppUsers,
} from "@/lib/api/app-users";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Users",
  robots: { index: false, follow: false },
};

function fmt(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default async function UsersPage({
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
  const q = typeof sp.q === "string" ? sp.q : undefined;
  const status = typeof sp.status === "string" ? sp.status : undefined;
  const cursor = typeof sp.cursor === "string" ? sp.cursor : undefined;

  // Keep stored ban state honest before listing (expired temp bans → active).
  await expireProjectUserBans(project.id);

  const { users, nextCursor } = await listAppUsers(project.id, {
    q,
    status,
    cursor,
  });
  const base = `/app/${project.id}/users`;

  const pageHref = (c: string | null) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (status) p.set("status", status);
    if (c) p.set("cursor", c);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-medium text-fg">Users</h1>
      <p className="mt-1 text-sm text-muted">
        People your app has reported through events or sync. Cautio records
        bans; your app enforces them via the status endpoint.
      </p>

      <Card className="mt-6" title="Filters">
        <form method="get" action={base} className="flex flex-wrap items-end gap-3">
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
              placeholder="Email or user id"
              className="mt-1.5 h-9 w-full rounded-md border border-line bg-base px-3 text-sm text-fg placeholder:text-dim"
            />
          </div>
          <div className="w-full sm:w-44">
            <label htmlFor="status" className="text-[13px] text-muted">
              Status
            </label>
            <select
              id="status"
              name="status"
              defaultValue={status ?? ""}
              className="mt-1.5 h-9 w-full rounded-md border border-line bg-base px-3 text-sm text-fg"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="banned">Banned</option>
            </select>
          </div>
          <Button type="submit" variant="secondary" size="sm">
            Filter
          </Button>
          {(q || status) && (
            <Link href={base} className="text-[13px] text-accent hover:text-fg">
              Clear filters
            </Link>
          )}
        </form>
      </Card>

      <div className="mt-6">
        {users.length === 0 ? (
          <EmptyState
            title={q || status ? "No matching users" : "No users yet"}
            description={
              q || status
                ? "Try a different search or status."
                : "Users appear when your server sends events with a user_id, or calls the sync endpoint."
            }
          />
        ) : (
          <>
            <Table caption="Synced users">
              <THead>
                <tr>
                  <TH>User</TH>
                  <TH>Status</TH>
                  <TH>First seen</TH>
                  <TH>Last seen</TH>
                </tr>
              </THead>
              <TBody>
                {users.map((u) => {
                  const banned = isEffectivelyBanned(u);
                  return (
                    <TR key={u.id}>
                      <TD>
                        <Link
                          href={`${base}/${u.id}`}
                          className="text-fg hover:text-accent"
                        >
                          <span className="block text-sm">
                            {u.email ?? u.external_id}
                          </span>
                          {u.email && (
                            <span className="block font-mono text-[12px] text-muted">
                              {u.external_id}
                            </span>
                          )}
                        </Link>
                      </TD>
                      <TD>
                        <Badge tone={banned ? "critical" : "success"}>
                          {banned
                            ? u.banned_until
                              ? "Temp banned"
                              : "Banned"
                            : "Active"}
                        </Badge>
                      </TD>
                      <TD className="text-muted">{fmt(u.first_seen)}</TD>
                      <TD className="text-muted">{fmt(u.last_seen)}</TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>

            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-[13px] text-muted">
                {users.length} user{users.length === 1 ? "" : "s"}
              </p>
              <nav aria-label="Users pagination" className="flex gap-2">
                {cursor && (
                  <Link
                    href={pageHref(null)}
                    className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg hover:border-fg/50 hover:bg-raised"
                  >
                    First page
                  </Link>
                )}
                {nextCursor && (
                  <Link
                    href={pageHref(nextCursor)}
                    className="flex h-8 items-center rounded-full border border-line-strong px-4 text-sm text-fg hover:border-fg/50 hover:bg-raised"
                  >
                    Next
                  </Link>
                )}
              </nav>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
