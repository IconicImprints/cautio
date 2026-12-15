"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import {
  createApiKeyAction,
  projectHasEventsAction,
  revokeApiKeyAction,
} from "./actions";
import type { ApiKeySummary } from "@/lib/api/keys";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CopyButton } from "@/components/ui/CopyButton";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Input, Select } from "@/components/ui/inputs";
import { Badge } from "@/components/ui/Badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";

const SCOPES = [
  {
    value: "ingest",
    label: "ingest",
    hint: "Send events and check ban status",
  },
] as const;

const EXPIRY_OPTIONS = [
  { value: "never", label: "Never" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "365d", label: "1 year" },
] as const;

const POLL_MS = 4_000;
const MAX_POLLS = 150; // ~10 minutes at 4s intervals
const MAX_ERRORS = 3;

function fmtDate(iso: string | null): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function KeyStatus({ k }: { k: ApiKeySummary }) {
  if (k.revoked_at) return <Badge tone="critical">revoked</Badge>;
  if (k.expires_at && new Date(k.expires_at) <= new Date())
    return <Badge tone="warning">expired</Badge>;
  return <Badge tone="success">active</Badge>;
}

/** Live "first event received" check for the one-time key panel. */
function FirstEventWatcher({ projectId }: { projectId: string }) {
  const [phase, setPhase] = useState<
    "waiting" | "received" | "stopped" | "error"
  >("waiting");
  const [runId, setRunId] = useState(0);

  useEffect(() => {
    if (phase !== "waiting") return;
    let polls = 0;
    let errors = 0;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      // Paused while the tab is hidden — the interval keeps firing but
      // no request is made, so hidden time never counts toward the cap.
      if (document.visibilityState === "hidden") return;
      polls += 1;
      const res = await projectHasEventsAction(projectId);
      if (stopped) return;
      if (res.status === "success" && res.hasEvents) {
        stopped = true;
        setPhase("received");
        return;
      }
      if (res.status === "error") {
        errors += 1;
        if (errors >= MAX_ERRORS) {
          stopped = true;
          setPhase("error");
          return;
        }
      } else {
        errors = 0;
      }
      if (polls >= MAX_POLLS) {
        stopped = true;
        setPhase("stopped");
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [projectId, phase, runId]);

  if (phase === "received") {
    return (
      <p role="status" className="text-sm text-ok">
        First event received — your integration works.
      </p>
    );
  }
  if (phase === "stopped") {
    return (
      <p role="status" className="text-sm text-muted">
        No event yet. Check again later.{" "}
        <button
          type="button"
          className="text-accent hover:underline"
          onClick={() => {
            setPhase("waiting");
            setRunId((n) => n + 1);
          }}
        >
          Check again
        </button>
      </p>
    );
  }
  if (phase === "error") {
    return (
      <p role="status" className="text-sm text-warn">
        Couldn&apos;t check for events.{" "}
        <button
          type="button"
          className="text-accent hover:underline"
          onClick={() => {
            setPhase("waiting");
            setRunId((n) => n + 1);
          }}
        >
          Try again
        </button>
      </p>
    );
  }
  return (
    <p role="status" className="text-sm text-muted">
      Waiting for your first event…
    </p>
  );
}

/** One-time secret panel: secret, warning, test-it commands, live check. */
function SecretPanel({
  secret,
  projectId,
  onDone,
}: {
  secret: string;
  projectId: string;
  onDone: () => void;
}) {
  const base = typeof window !== "undefined" ? window.location.origin : "";
  const curlCmd = `curl -X POST "${base}/v1/events" \\
  -H "Authorization: Bearer ${secret}" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"auth.login_failed",
       "severity":"warning",
       "payload":{"user_id":"user_123"}}'`;
  const psCmd = `$headers = @{
  "Authorization" = "Bearer ${secret}"
  "Content-Type" = "application/json"
}
Invoke-RestMethod -Uri "${base}/v1/events" -Method Post \`
  -Headers $headers -Body '{"type":"auth.login_failed","severity":"warning","payload":{"user_id":"user_123"}}'`;

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-warn/40 bg-warn/5 px-3 py-2 text-sm text-warn">
        This secret is shown once. Store it somewhere safe — Cautio only
        keeps a hash and cannot show it again.
      </div>
      <div className="flex items-center gap-2">
        <code className="code-soft-wrap min-w-0 flex-1 rounded-md border border-line bg-base px-3 py-2 font-mono text-[13px] text-fg">
          {secret}
        </code>
        <CopyButton text={secret} label="Copy secret" />
      </div>

      <div>
        <p className="text-[13px] font-medium text-fg">Test it</p>
        <p className="mt-0.5 text-[12px] text-muted">
          Run one of these on your server to send a first event. The key is
          embedded here only — it is never stored or logged.
        </p>
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex items-start gap-2">
            <pre className="code-soft-wrap min-w-0 flex-1 rounded-md border border-line bg-base px-3 py-2 font-mono text-[12px] leading-relaxed text-fg">
              <code>{curlCmd}</code>
            </pre>
            <CopyButton text={curlCmd} label="Copy curl command" />
          </div>
          <div className="flex items-start gap-2">
            <pre className="code-soft-wrap min-w-0 flex-1 rounded-md border border-line bg-base px-3 py-2 font-mono text-[12px] leading-relaxed text-fg">
              <code>{psCmd}</code>
            </pre>
            <CopyButton text={psCmd} label="Copy PowerShell command" />
          </div>
        </div>
      </div>

      <FirstEventWatcher projectId={projectId} />

      <div>
        <Button variant="secondary" size="sm" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

export function KeysManager({
  projectId,
  keys,
}: {
  projectId: string;
  keys: ApiKeySummary[];
}) {
  const [state, formAction, pending] = useActionState(createApiKeyAction, {
    status: "idle" as const,
  });
  const [revokeTarget, setRevokeTarget] = useState<ApiKeySummary | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [revoking, startRevoke] = useTransition();
  const alertRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "error" && state.message) alertRef.current?.focus();
  }, [state]);

  const confirmRevoke = () => {
    if (!revokeTarget) return;
    setRevokeError(null);
    startRevoke(async () => {
      const res = await revokeApiKeyAction(revokeTarget.id, projectId);
      if (res.status === "error") {
        setRevokeError(res.message ?? "Could not revoke the key.");
      } else {
        setRevokeTarget(null);
      }
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <Card title="Create a key">
        {state.status === "success" && state.secret ? (
          <SecretPanel
            secret={state.secret}
            projectId={projectId}
            onDone={() => {
              formRef.current?.reset();
              // Clear the one-time secret from view.
              window.location.reload();
            }}
          />
        ) : (
          <form ref={formRef} action={formAction} className="flex flex-col gap-4" noValidate>
            <input type="hidden" name="project_id" value={projectId} />
            {state.status === "error" && state.message && (
              <div
                ref={alertRef}
                role="alert"
                tabIndex={-1}
                className="rounded-md border border-crit/30 bg-crit/5 px-3 py-2 text-sm text-crit focus-visible:outline-2 focus-visible:outline-accent"
              >
                {state.message}
              </div>
            )}
            <Input
              id="key-name"
              name="name"
              label="Key name"
              hint="e.g. Production server, CI pipeline."
              autoComplete="off"
              required
              maxLength={80}
              error={state.fieldErrors?.name}
            />
            <fieldset>
              <legend className="text-[13px] text-muted">Scopes</legend>
              <div className="mt-2 flex flex-col gap-2">
                {SCOPES.map((s) => (
                  <label
                    key={s.value}
                    className="flex items-center gap-2 text-sm text-fg"
                  >
                    <input
                      type="checkbox"
                      name="scopes"
                      value={s.value}
                      defaultChecked={s.value === "ingest"}
                      className="h-4 w-4 accent-[var(--color-accent)]"
                    />
                    <span className="font-mono text-[13px]">{s.label}</span>
                    <span className="text-[12px] text-muted">{s.hint}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Select
              id="key-expiry"
              name="expires_in"
              label="Expires"
              hint="The key stops working after this period."
              defaultValue="never"
            >
              {EXPIRY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
            <div>
              <Button type="submit" size="sm" loading={pending} aria-busy={pending}>
                Generate key
              </Button>
            </div>
          </form>
        )}
      </Card>

      <Card title="Keys">
        {keys.length === 0 ? (
          <p className="text-sm text-muted">
            No API keys yet. Generate one above to start sending events.
          </p>
        ) : (
          <Table caption="API keys">
            <THead>
              <tr>
                <TH>Name</TH>
                <TH>Prefix</TH>
                <TH>Scopes</TH>
                <TH>Status</TH>
                <TH>Created</TH>
                <TH>Last used</TH>
                <TH>Expires</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {keys.map((k) => (
                <TR key={k.id}>
                  <TD className="font-medium">{k.name}</TD>
                  <TD className="font-mono text-[13px] text-muted">{k.prefix}…</TD>
                  <TD className="text-[13px] text-muted">{k.scopes.join(", ") || "—"}</TD>
                  <TD>
                    <KeyStatus k={k} />
                  </TD>
                  <TD className="text-muted">{fmtDate(k.created_at)}</TD>
                  <TD className="text-muted">{fmtDate(k.last_used_at)}</TD>
                  <TD className="text-muted">{fmtDate(k.expires_at)}</TD>
                  <TD className="text-right">
                    {k.revoked_at ? null : (
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setRevokeError(null);
                          setRevokeTarget(k);
                        }}
                      >
                        Revoke
                      </Button>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <ConfirmDialog
        open={revokeTarget !== null}
        onClose={() => setRevokeTarget(null)}
        onConfirm={confirmRevoke}
        title={`Revoke “${revokeTarget?.name ?? ""}”?`}
        description="Anything using this key will stop working immediately. This cannot be undone."
        confirmLabel="Revoke key"
        loading={revoking}
      />
      {revokeError && (
        <p role="alert" className="text-sm text-crit">
          {revokeError}
        </p>
      )}
    </div>
  );
}
