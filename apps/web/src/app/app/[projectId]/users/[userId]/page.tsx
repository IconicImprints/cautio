import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { CopyButton } from "@/components/ui/CopyButton";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import {
  expireProjectUserBans,
  getAppUser,
  isEffectivelyBanned,
  listUserEvents,
  listUserModeration,
} from "@/lib/api/app-users";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ModerationManager } from "../ModerationManager";

export const instant = false;

export const metadata: Metadata = {
  title: "User",
  robots: { index: false, follow: false },
};

const ACTION_LABEL: Record<string, string> = {
  ban: "Banned",
  temp_ban: "Temp banned",
  unban: "Unbanned",
  note: "Note",
};

function fmt(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default async function UserProfilePage({
  params,
}: {
  params: Promise<{ projectId: string; userId: string }>;
}) {
  const { projectId, userId } = await params;
  if (
    !uuidSchema.safeParse(projectId).success ||
    !uuidSchema.safeParse(userId).success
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

  await expireProjectUserBans(project.id);
  const user = await getAppUser(project.id, userId);
  if (!user) notFound();

  const [events, actions] = await Promise.all([
    listUserEvents(project.id, user.external_id),
    listUserModeration(project.id, user.id),
  ]);

  const banned = isEffectivelyBanned(user);
  const base = `/app/${project.id}`;
  const hdrs = await headers();
  const host =
    hdrs.get("x-forwarded-host") ?? hdrs.get("host") ?? "cautio-web.vercel.app";
  const proto = hdrs.get("x-forwarded-proto") ?? "https";
  const statusSnippet = `curl -s ${proto}://${host}/v1/users/${encodeURIComponent(user.external_id)}/status \\\n  -H "Authorization: Bearer $CAUTIO_API_KEY"`;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <Link
        href={`${base}/users`}
        className="text-[13px] text-accent hover:text-fg"
      >
        ← Back to users
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-lg font-medium text-fg">
          {user.external_id}
        </h1>
        <Badge tone={banned ? "critical" : "success"}>
          {banned
            ? user.banned_until
              ? `Temp banned until ${fmt(user.banned_until)}`
              : "Banned"
            : "Active"}
        </Badge>
      </div>
      {user.email && <p className="mt-1 text-sm text-muted">{user.email}</p>}

      <div className="mt-6 rounded-md border border-line bg-raised/40 px-4 py-3">
        <p className="text-sm text-fg">
          <span className="font-medium">Cautio records bans.</span> Your app
          must call the status endpoint to enforce them — Cautio cannot
          block users itself.
        </p>
        {banned && user.ban_reason && (
          <p className="mt-1 text-[13px] text-muted">Reason: {user.ban_reason}</p>
        )}
        <div className="mt-3 flex items-center gap-2">
          <code className="code-soft-wrap min-w-0 flex-1 rounded border border-line bg-base px-2 py-1.5 font-mono text-[12px] text-fg">
            {statusSnippet}
          </code>
          <CopyButton text={statusSnippet} label="Copy status check" />
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          <Card title="Details">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-[13px] text-muted">First seen</dt>
                <dd className="mt-1 text-sm text-fg">{fmt(user.first_seen)}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">Last seen</dt>
                <dd className="mt-1 text-sm text-fg">{fmt(user.last_seen)}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">Email</dt>
                <dd className="mt-1 text-sm text-fg">{user.email ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-[13px] text-muted">Notes</dt>
                <dd className="mt-1 text-sm text-fg">{user.notes ?? "—"}</dd>
              </div>
            </dl>
          </Card>

          <Card title="Recent events">
            {events.length === 0 ? (
              <p className="text-sm text-muted">No events for this user yet.</p>
            ) : (
              <Table caption="Events for this user">
                <THead>
                  <tr>
                    <TH>Type</TH>
                    <TH>Severity</TH>
                    <TH>Occurred</TH>
                  </tr>
                </THead>
                <TBody>
                  {events.map((e) => (
                    <TR key={e.id}>
                      <TD>
                        <Link
                          href={`${base}/events/${e.id}`}
                          className="font-mono text-[13px] text-fg hover:text-accent"
                        >
                          {e.type}
                        </Link>
                      </TD>
                      <TD className="text-muted">{e.severity}</TD>
                      <TD className="text-muted">{fmt(e.occurred_at)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          <Card title="Moderation history">
            {actions.length === 0 ? (
              <p className="text-sm text-muted">No moderation actions yet.</p>
            ) : (
              <Table caption="Moderation history">
                <THead>
                  <tr>
                    <TH>Action</TH>
                    <TH>Reason</TH>
                    <TH>When</TH>
                  </tr>
                </THead>
                <TBody>
                  {actions.map((a) => (
                    <TR key={a.id}>
                      <TD>
                        <Badge
                          tone={
                            a.action === "ban" || a.action === "temp_ban"
                              ? "critical"
                              : a.action === "unban"
                                ? "success"
                                : "neutral"
                          }
                        >
                          {ACTION_LABEL[a.action] ?? a.action}
                        </Badge>
                      </TD>
                      <TD className="max-w-64 truncate text-muted">
                        <span title={a.reason ?? undefined}>{a.reason ?? "—"}</span>
                      </TD>
                      <TD className="text-muted">{fmt(a.created_at)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>

        <div>
          <ModerationManager
            projectId={project.id}
            externalId={user.external_id}
            isBanned={banned}
          />
        </div>
      </div>
    </div>
  );
}
