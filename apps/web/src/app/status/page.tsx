import type { Metadata } from "next";
import { createSupabaseAnonClient } from "@/lib/supabase/anon";

export const metadata: Metadata = {
  title: "Status",
  description: "Cautio service status and recent operational health.",
};

export const instant = false;

interface StatusData {
  api: string;
  ingest_pending: number;
  oldest_pending_at: string | null;
  oldest_pending_age_seconds: number | null;
  worker_last_run_at: string | null;
  worker_last_status: string;
  worker_last_claimed: number;
  worker_last_processed: number;
  worker_last_alerts: number;
  events_failed_24h: number;
  notifications_failed_24h: number;
  generated_at: string;
}

function StatusRow({ label, value, tone }: { label: string; value: string; tone?: "ok" | "warn" | "bad" }) {
  const color =
    tone === "bad" ? "text-critical" : tone === "warn" ? "text-warning" : "text-fg";
  return (
    <div className="flex items-center justify-between border-b border-line py-3 last:border-0">
      <span className="text-sm text-muted">{label}</span>
      <span className={`text-sm font-medium ${color}`}>{value}</span>
    </div>
  );
}

export default async function StatusPage() {
  let status: StatusData | null = null;
  let fetchFailed = false;
  try {
    const supabase = createSupabaseAnonClient();
    const { data, error } = await supabase.rpc("public_status");
    if (error) fetchFailed = true;
    else status = data as unknown as StatusData;
  } catch {
    fetchFailed = true;
  }

  const workerOk = status?.worker_last_status === "operational";
  const pending = status?.ingest_pending ?? 0;
  const oldestAge = status?.oldest_pending_age_seconds ?? null;
  // Inline processing handles the common case; a pending event older than
  // 10 minutes means the queue is genuinely stuck.
  const queueStale = oldestAge !== null && oldestAge > 600;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-16 sm:px-6">
      <h1 className="text-2xl font-medium text-fg">Cautio status</h1>
      <p className="mt-1 text-sm text-muted">
        Live operational summary. Updated{" "}
        {status ? new Date(status.generated_at).toLocaleString() : "—"}.
      </p>

      <section className="mt-8 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted">
          Overall
        </h2>
        <div className="mt-3">
          <StatusRow
            label="API & ingestion"
            value={fetchFailed ? "Unknown" : "Operational"}
            tone={fetchFailed ? "warn" : "ok"}
          />
          <StatusRow
            label="Event worker"
            value={
              !status
                ? "Unknown"
                : workerOk
                  ? "Operational"
                  : status.worker_last_status === "degraded"
                    ? "Degraded"
                    : "No runs yet"
            }
            tone={!status ? "warn" : workerOk && !queueStale ? "ok" : "bad"}
          />
          <StatusRow
            label="Notifications"
            value={
              status
                ? (status.notifications_failed_24h ?? 0) > 0
                  ? `${status.notifications_failed_24h} failed (24h)`
                  : "Operational"
                : "Unknown"
            }
            tone={status && status.notifications_failed_24h > 0 ? "warn" : "ok"}
          />
        </div>
      </section>

      <section className="mt-6 rounded-lg border border-line bg-surface p-5">
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted">
          Worker (last run)
        </h2>
        <div className="mt-3">
          <StatusRow
            label="Last run"
            value={status?.worker_last_run_at ? new Date(status.worker_last_run_at).toLocaleString() : "Never"}
          />
          <StatusRow label="Events claimed" value={String(status?.worker_last_claimed ?? 0)} />
          <StatusRow label="Events processed" value={String(status?.worker_last_processed ?? 0)} />
          <StatusRow label="Alerts generated" value={String(status?.worker_last_alerts ?? 0)} />
          <StatusRow
            label="Pending events"
            value={String(pending)}
            tone={pending > 500 || queueStale ? "warn" : "ok"}
          />
          <StatusRow
            label="Oldest pending event"
            value={
              oldestAge === null
                ? "None"
                : oldestAge < 60
                  ? `${oldestAge}s ago`
                  : oldestAge < 3600
                    ? `${Math.floor(oldestAge / 60)}m ago`
                    : `${Math.floor(oldestAge / 3600)}h ago`
            }
            tone={queueStale ? "bad" : "ok"}
          />
          <StatusRow
            label="Failed events (24h)"
            value={String(status?.events_failed_24h ?? 0)}
            tone={(status?.events_failed_24h ?? 0) > 0 ? "warn" : "ok"}
          />
        </div>
      </section>

      <p className="mt-6 text-xs text-muted">
        This page shows coarse operational counters only — no customer data,
        event payloads, or infrastructure details. For incident history see
        the project dashboard or contact support.
      </p>
    </main>
  );
}
