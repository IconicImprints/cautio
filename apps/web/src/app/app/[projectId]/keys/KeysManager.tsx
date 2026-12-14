"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { createApiKeyAction, revokeApiKeyAction } from "./actions";
import type { ApiKeySummary } from "@/lib/api/keys";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CopyButton } from "@/components/ui/CopyButton";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/inputs";
import { Badge } from "@/components/ui/Badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";

const SCOPES = [
  { value: "ingest", label: "ingest", hint: "Send security events" },
  { value: "read", label: "read", hint: "Read project data" },
] as const;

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
          <div className="flex flex-col gap-3">
            <p className="text-sm text-fg">
              {state.message ?? "Copy the secret now — it will not be shown again."}
            </p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded-md border border-line bg-base px-3 py-2 font-mono text-[13px] text-fg">
                {state.secret}
              </code>
              <CopyButton text={state.secret} label="Copy secret" />
            </div>
            <div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  formRef.current?.reset();
                  // Clear the one-time secret from view.
                  window.location.reload();
                }}
              >
                Done
              </Button>
            </div>
          </div>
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
            <Input
              id="key-expiry"
              name="expires_at"
              label="Expires at (optional)"
              type="datetime-local"
              hint="Leave empty for no expiry."
            />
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
