"use client";

import { useActionState, useState, useTransition } from "react";
import {
  createWebhookAction,
  setMyNotificationPrefAction,
  deleteWebhookAction,
  purgeEventsDryRunAction,
  rotateWebhookSecretAction,
  saveNotificationPrefsAction,
  updateWebhookAction,
  type WebhookResult,
} from "./actions";
import type {
  DeliverySummary,
  NotificationPrefs,
  ProjectSettings,
  WebhookSummary,
} from "@/lib/api/notifications";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CopyButton } from "@/components/ui/CopyButton";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Field, Input, Select } from "@/components/ui/inputs";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { useToast } from "@/components/ui/Toast";

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function DeliveryBadge({ status }: { status: string }) {
  const tone =
    status === "sent" ? "success" : status === "failed" ? "critical" : status === "pending" ? "warning" : "neutral";
  return <Badge tone={tone as "success" | "critical" | "warning" | "neutral"}>{status}</Badge>;
}

export function NotificationsManager({
  projectId,
  webhooks,
  prefs,
  settings,
  deliveries,
  myPrefs,
  emailEnabled,
}: {
  projectId: string;
  webhooks: WebhookSummary[];
  prefs: NotificationPrefs;
  settings: ProjectSettings;
  deliveries: DeliverySummary[];
  myPrefs: NotificationPrefs;
  emailEnabled: boolean;
}) {
  const toast = useToast();
  const [state, formAction, pending] = useActionState<WebhookResult, FormData>(
    createWebhookAction,
    { status: "idle" },
  );
  const [prefsState, prefsAction, prefsPending] = useActionState(
    saveNotificationPrefsAction,
    { status: "idle" },
  );
  const [myState, myAction, myPending] = useActionState(
    setMyNotificationPrefAction,
    { status: "idle" },
  );
  const [deleting, setDeleting] = useState<WebhookSummary | null>(null);
  const [rotating, setRotating] = useState<WebhookSummary | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [dryRun, setDryRun] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  return (
    <div className="space-y-8">
      {/* Webhooks */}
      <Card>
        <h2 className="text-base font-medium text-fg">Webhooks</h2>
        <p className="mt-1 text-sm text-muted">
          Cautio POSTs a signed <code className="font-mono text-[13px]">alert.created</code>{" "}
          payload to each endpoint. Verify with{" "}
          <code className="font-mono text-[13px]">X-Cautio-Signature</code> (HMAC-SHA256 of{" "}
          <code className="font-mono text-[13px]">timestamp.bodyHash</code> using your secret).
        </p>

        {state.status === "success" && state.secret && (
          <div className="mt-4 rounded-md border border-line bg-surface-2 p-3">
            <p className="text-sm text-fg">{state.message}</p>
            <div className="mt-2 flex items-center gap-2">
              <code className="rounded bg-surface px-2 py-1 font-mono text-[13px] text-fg">
                {state.secret}
              </code>
              <CopyButton text={state.secret} label="Copy secret" />
            </div>
          </div>
        )}
        {state.status === "error" && (
          <p className="mt-3 text-sm text-critical" role="alert">{state.message}</p>
        )}

        <form action={formAction} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <input type="hidden" name="project_id" value={projectId} />
          <Field label="Endpoint URL" htmlFor="wh-url">
            <Input
              id="wh-url"
              name="url"
              type="url"
              required
              placeholder="https://example.com/cautio-webhook"
              aria-describedby={state.fieldErrors?.url ? "wh-url-err" : undefined}
            />
            {state.fieldErrors?.url && (
              <p id="wh-url-err" className="mt-1 text-sm text-critical">{state.fieldErrors.url}</p>
            )}
          </Field>
          <Button type="submit" disabled={pending}>
            {pending ? "Adding…" : "Add webhook"}
          </Button>
        </form>

        {webhooks.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No webhooks configured.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <Table>
              <THead>
                <TR>
                  <TH>URL</TH>
                  <TH>Events</TH>
                  <TH>Status</TH>
                  <TH>Created</TH>
                  <TH><span className="sr-only">Actions</span></TH>
                </TR>
              </THead>
              <TBody>
                {webhooks.map((w) => (
                  <TR key={w.id}>
                    <TD className="max-w-[280px] truncate font-mono text-[13px]">{w.url}</TD>
                    <TD className="text-[13px]">{w.events.join(", ")}</TD>
                    <TD>
                      <Badge tone={w.enabled ? "success" : "neutral"}>{w.enabled ? "enabled" : "disabled"}</Badge>
                    </TD>
                    <TD className="text-[13px] text-muted">{fmtDate(w.created_at)}</TD>
                    <TD>
                      <div className="flex gap-2">
                        <Button
                          variant="ghost"
                          onClick={() =>
                            startTransition(async () => {
                              const r = await updateWebhookAction({
                                webhookId: w.id,
                                projectId,
                                enabled: !w.enabled,
                              });
                              toast(r.status === "success" ? "Webhook updated." : (r.message ?? "Failed."));
                            })
                          }
                          disabled={busy}
                        >
                          {w.enabled ? "Disable" : "Enable"}
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setRotating(w)}
                          disabled={busy}
                        >
                          Rotate secret
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={() => setDeleting(w)}
                          disabled={busy}
                        >
                          Delete
                        </Button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        )}
      </Card>

      {/* Preferences + retention */}
      <Card>
        <h2 className="text-base font-medium text-fg">Notification preferences</h2>
        <form action={prefsAction} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="project_id" value={projectId} />
          {emailEnabled ? (
            <label className="flex items-center gap-2 text-sm text-fg">
              <input type="checkbox" name="email_enabled" defaultChecked={prefs.email_enabled} className="h-4 w-4" />
              Email me when alerts are created
            </label>
          ) : (
            <input type="hidden" name="email_enabled" value={prefs.email_enabled ? "on" : ""} />
          )}
          <Field label="Minimum severity" htmlFor="min-sev">
            <Select id="min-sev" name="min_severity" defaultValue={prefs.min_severity}>
              <option value="info">info and above</option>
              <option value="warning">warning and above</option>
              <option value="critical">critical only</option>
            </Select>
          </Field>
          <Field label="Event retention (days)" htmlFor="ret-days" hint="Events older than this are purged unless referenced by an open alert.">
            <Input
              id="ret-days"
              name="retention_days"
              type="number"
              min={7}
              max={3650}
              defaultValue={settings.retention_days}
            />
          </Field>
          <div className="flex items-end gap-3">
            <Button type="submit" disabled={prefsPending}>
              {prefsPending ? "Saving…" : "Save settings"}
            </Button>
            {prefsState.status === "success" && (
              <span className="text-sm text-success">{prefsState.message}</span>
            )}
            {prefsState.status === "error" && (
              <span className="text-sm text-critical">{prefsState.message}</span>
            )}
          </div>
        </form>
        <div className="mt-4">
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              startTransition(async () => {
                const r = await purgeEventsDryRunAction(projectId);
                setDryRun(r.message ?? "Dry run complete.");
              })
            }
          >
            Dry-run retention purge
          </Button>
          {dryRun && <p className="mt-2 text-sm text-muted">{dryRun}</p>}
          <p className="mt-2 text-xs text-muted">
            Dry run only reports what would be deleted. Actual purges run via the
            retention script with explicit authorization.
          </p>
        </div>
      </Card>

      {/* Per-user preferences — only meaningful when email delivery exists */}
      {emailEnabled && (
      <Card>
        <h2 className="text-base font-medium text-fg">My email preferences</h2>
        <p className="mt-1 text-sm text-muted">
          Your personal alert emails for this project. Project-level settings
          above act as the baseline; these override them for you only.
        </p>
        <form action={myAction} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="project_id" value={projectId} />
          <label className="flex items-center gap-2 text-sm text-fg">
            <input
              type="checkbox"
              name="email_enabled"
              defaultChecked={myPrefs.email_enabled}
              className="h-4 w-4"
            />
            Email me about alerts
          </label>
          <Field label="Minimum severity for me" htmlFor="my-min-sev">
            <Select id="my-min-sev" name="min_severity" defaultValue={myPrefs.min_severity}>
              <option value="info">info and above</option>
              <option value="warning">warning and above</option>
              <option value="critical">critical only</option>
            </Select>
          </Field>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={myPending}>
              {myPending ? "Saving…" : "Save my preferences"}
            </Button>
            {myState.status === "success" && (
              <span className="text-sm text-success">{myState.message}</span>
            )}
            {myState.status === "error" && (
              <span className="text-sm text-critical">{myState.message}</span>
            )}
          </div>
        </form>
      </Card>
      )}

      {/* Recent deliveries */}
      <Card>
        <h2 className="text-base font-medium text-fg">Recent deliveries</h2>
        {deliveries.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No notification deliveries yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <Table>
              <THead>
                <TR>
                  <TH>Channel</TH>
                  <TH>Status</TH>
                  <TH>Attempts</TH>
                  <TH>Response</TH>
                  <TH>When</TH>
                </TR>
              </THead>
              <TBody>
                {deliveries.map((d) => (
                  <TR key={d.id}>
                    <TD className="text-[13px]">{d.channel}</TD>
                    <TD><DeliveryBadge status={d.status} /></TD>
                    <TD className="text-[13px]">{d.attempts}</TD>
                    <TD className="max-w-[220px] truncate text-[13px] text-muted">
                      {d.last_error ?? (d.response_code ? `HTTP ${d.response_code}` : "—")}
                    </TD>
                    <TD className="text-[13px] text-muted">{fmtDate(d.created_at)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        )}
      </Card>

      {newSecret && (
        <div className="rounded-md border border-line bg-surface-2 p-3">
          <p className="text-sm text-fg">New webhook secret:</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="rounded bg-surface px-2 py-1 font-mono text-[13px]">{newSecret}</code>
            <CopyButton text={newSecret} label="Copy secret" />
            <Button variant="ghost" onClick={() => setNewSecret(null)}>Dismiss</Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete webhook?"
        description={`Deliveries to ${deleting?.url ?? "this endpoint"} will stop immediately. This cannot be undone.`}
        confirmLabel="Delete webhook"
        onConfirm={() => {
          if (!deleting) return;
          startTransition(async () => {
            const r = await deleteWebhookAction(deleting.id, projectId);
            toast(r.status === "success" ? "Webhook deleted." : (r.message ?? "Failed."));
            setDeleting(null);
          });
        }}
        onClose={() => setDeleting(null)}
      />
      <ConfirmDialog
        open={rotating !== null}
        title="Rotate webhook secret?"
        description="The current secret stops working immediately. Update your endpoint with the new secret shown after rotation."
        confirmLabel="Rotate secret"
        onConfirm={() => {
          if (!rotating) return;
          startTransition(async () => {
            const r = await rotateWebhookSecretAction(rotating.id, projectId);
            if (r.status === "success" && r.secret) setNewSecret(r.secret);
            toast(r.status === "success" ? "Secret rotated." : (r.message ?? "Failed."));
            setRotating(null);
          });
        }}
        onClose={() => setRotating(null)}
      />
    </div>
  );
}
