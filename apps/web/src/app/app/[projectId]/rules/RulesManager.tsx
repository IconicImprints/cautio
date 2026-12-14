"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { deleteRuleAction, saveRuleAction } from "./actions";
import type { DetectionRule } from "@/lib/api/rules";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Input, Textarea } from "@/components/ui/inputs";
import { Badge } from "@/components/ui/Badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/States";

function RuleForm({
  projectId,
  rule,
  onDone,
}: {
  projectId: string;
  rule?: DetectionRule;
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState(saveRuleAction, {
    status: "idle" as const,
  });
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error" && state.message) alertRef.current?.focus();
    if (state.status === "success") onDone();
  }, [state, onDone]);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="project_id" value={projectId} />
      {rule && <input type="hidden" name="rule_id" value={rule.id} />}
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
      {state.status === "success" && state.message && (
        <p role="status" className="text-sm text-ok">
          {state.message}
        </p>
      )}
      <Input
        id="rule-name"
        name="name"
        label="Rule name"
        defaultValue={rule?.name}
        required
        maxLength={80}
        error={state.fieldErrors?.name}
      />
      <Input
        id="rule-type"
        name="type"
        label="Rule type"
        hint="A label for the detection, e.g. repeated_failed_logins."
        defaultValue={rule?.type}
        required
        maxLength={120}
        error={state.fieldErrors?.type}
      />
      <Textarea
        id="rule-config"
        name="config"
        label="Config (JSON, optional)"
        hint="Inert configuration stored as JSON — it is never executed."
        rows={4}
        defaultValue={rule ? JSON.stringify(rule.config, null, 2) : "{}"}
        className="font-mono text-[13px]"
        error={state.fieldErrors?.config}
      />
      <label className="flex items-center gap-2 text-sm text-fg">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={rule?.enabled ?? true}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
        Enabled
      </label>
      <div className="flex gap-3">
        <Button type="submit" size="sm" loading={pending} aria-busy={pending}>
          {rule ? "Save changes" : "Create rule"}
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function RulesManager({
  projectId,
  rules,
}: {
  projectId: string;
  rules: DetectionRule[];
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<DetectionRule | null>(null);
  const [deleting, setDeleting] = useState<DetectionRule | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingPending, startDelete] = useTransition();

  const confirmDelete = () => {
    if (!deleting) return;
    setDeleteError(null);
    startDelete(async () => {
      const res = await deleteRuleAction(deleting.id, projectId);
      if (res.status === "error") {
        setDeleteError(res.message ?? "Could not delete the rule.");
      } else {
        setDeleting(null);
      }
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {creating ? (
        <Card title="New rule">
          <RuleForm projectId={projectId} onDone={() => setCreating(false)} />
        </Card>
      ) : editing ? (
        <Card title={`Edit “${editing.name}”`}>
          <RuleForm
            projectId={projectId}
            rule={editing}
            onDone={() => setEditing(null)}
          />
        </Card>
      ) : (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setCreating(true)}>
            New rule
          </Button>
        </div>
      )}

      {rules.length === 0 && !creating ? (
        <EmptyState
          title="No detection rules"
          description="Rules describe what Cautio should watch for. Create one to start detecting patterns in your events."
          action={
            <Button size="sm" onClick={() => setCreating(true)}>
              Create your first rule
            </Button>
          }
        />
      ) : rules.length > 0 ? (
        <Card title="Rules">
          <Table caption="Detection rules">
            <THead>
              <tr>
                <TH>Name</TH>
                <TH>Type</TH>
                <TH>Status</TH>
                <TH>Updated</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {rules.map((r) => (
                <TR key={r.id}>
                  <TD className="font-medium">{r.name}</TD>
                  <TD className="font-mono text-[13px] text-muted">{r.type}</TD>
                  <TD>
                    <Badge tone={r.enabled ? "success" : "neutral"}>
                      {r.enabled ? "enabled" : "disabled"}
                    </Badge>
                  </TD>
                  <TD className="text-muted">
                    {new Date(r.updated_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </TD>
                  <TD className="text-right">
                    <span className="inline-flex gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setCreating(false);
                          setEditing(r);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleting(r);
                        }}
                      >
                        Delete
                      </Button>
                    </span>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title={`Delete “${deleting?.name ?? ""}”?`}
        description="This rule will stop evaluating events. This cannot be undone."
        confirmLabel="Delete rule"
        loading={deletingPending}
      />
      {deleteError && (
        <p role="alert" className="text-sm text-crit">
          {deleteError}
        </p>
      )}
    </div>
  );
}
