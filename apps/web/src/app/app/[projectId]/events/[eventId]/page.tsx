import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, SeverityDot } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { getEvent } from "@/lib/api/events";
import { eventUserId, findAppUserByExternalId } from "@/lib/api/app-users";
import { uuidSchema } from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const instant = false;

export const metadata: Metadata = {
  title: "Event",
  robots: { index: false, follow: false },
};

const SEV_TONE = { info: "info", warning: "warning", critical: "critical" } as const;

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <h3 className="text-[13px] font-medium text-muted">{label}</h3>
      <pre className="code-soft-wrap mt-2 rounded-md border border-line bg-base p-3 font-mono text-[12px] text-fg">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ projectId: string; eventId: string }>;
}) {
  const { projectId, eventId } = await params;
  if (
    !uuidSchema.safeParse(projectId).success ||
    !uuidSchema.safeParse(eventId).success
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

  const event = await getEvent(eventId);
  // RLS already scopes to the caller's org; a foreign or missing event is a 404.
  if (!event || event.project_id !== project.id) notFound();

  const uid = eventUserId(event.payload);
  const appUser = uid ? await findAppUserByExternalId(project.id, uid) : null;

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "medium",
    });

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link
        href={`/app/${project.id}/events`}
        className="text-[13px] text-accent hover:text-fg"
      >
        ← Back to events
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-lg font-medium text-fg">{event.type}</h1>
        <Badge tone={SEV_TONE[event.severity as keyof typeof SEV_TONE] ?? "neutral"}>
          <SeverityDot
            tone={SEV_TONE[event.severity as keyof typeof SEV_TONE] ?? "neutral"}
          />
          {event.severity}
        </Badge>
        <Badge tone={event.status === "processed" ? "success" : event.status === "failed" ? "critical" : "neutral"}>
          {event.status}
        </Badge>
      </div>

      <Card className="mt-6" title="Details">
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-[13px] text-muted">Occurred</dt>
            <dd className="mt-1 text-sm text-fg">{fmt(event.occurred_at)}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Received</dt>
            <dd className="mt-1 text-sm text-fg">{fmt(event.received_at)}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Event ID</dt>
            <dd className="mt-1 font-mono text-[13px] text-fg">{event.id}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">API key</dt>
            <dd className="mt-1 font-mono text-[13px] text-fg">
              {event.api_key_id ?? "—"}
            </dd>
          </div>
          {uid && (
            <div>
              <dt className="text-[13px] text-muted">User</dt>
              <dd className="mt-1 text-sm">
                {appUser ? (
                  <Link
                    href={`/app/${project.id}/users/${appUser.id}`}
                    className="text-accent hover:text-fg"
                  >
                    {appUser.email ?? appUser.external_id}
                  </Link>
                ) : (
                  <span className="font-mono text-[13px] text-fg">{uid}</span>
                )}
              </dd>
            </div>
          )}
        </dl>
      </Card>

      <div className="mt-6 flex flex-col gap-6">
        <JsonBlock label="Payload" value={event.payload} />
        <JsonBlock label="Source" value={event.source} />
      </div>
    </div>
  );
}
