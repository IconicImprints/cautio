"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { deleteRuleAction, saveRuleAction } from "./actions";
import type { DetectionRule } from "@/lib/api/rules";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Input, Select } from "@/components/ui/inputs";
import { Badge } from "@/components/ui/Badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/States";

const KNOWN_EVENT_TYPES = ["auth.login_failed", "auth.login_success"];

const SEVERITY_OPTIONS = [
  { value: "warning", label: "Warning" },
  { value: "critical", label: "Critical" },
  { value: "info", label: "Info" },
] as const;

/** Human label for a source./payload. dotted path. */
function friendlyPath(path: string): string {
  if (path === "payload.user_id" || path === "payload.userId") return "user";
  if (path === "payload.ip" || path === "source.ip") return "IP address";
  return path;
}

/** One-sentence description of what a stored rule does. */
export function describeRule(rule: DetectionRule): string {
  const c = (rule.config ?? {}) as Record<string, unknown>;
  const num = (v: unknown, d: number) =>
    typeof v === "number" && Number.isFinite(v) ? v : d;
  const str = (v: unknown) => (typeof v === "string" && v ? v : null);
  const eventType = str(c.event_type) ?? "any event";
  const windowMin = num(c.window_minutes, 15);
  const threshold = num(c.threshold, 5);

  if (rule.type === "event_threshold") {
    const groupBy = str(c.group_by);
    const scope = groupBy
      ? ` for the same ${friendlyPath(groupBy)}`
      : " across the project";
    return `Alert when ${threshold} or more ${eventType} events happen within ${windowMin} minutes${scope}.`;
  }
  if (rule.type === "distinct_field_threshold") {
    const field = str(c.field);
    return `Alert when ${threshold} or more different ${field ? friendlyPath(field) : "field"} values appear in ${eventType} events within ${windowMin} minutes.`;
  }
  return `Custom rule type “${rule.type}”.`;
}

type Kind = "repeated" | "distinct";

interface GuidedState {
  kind: Kind;
  eventType: string;
  threshold: string;
  windowMinutes: string;
  severity: string;
  /** For repeated: "" = whole project, else a source./payload. path. */
  groupBy: string;
  /** For distinct: the field whose distinct values are counted. */
  field: string;
  customGroup: string;
  customField: string;
}

const CUSTOM = "__custom__";
const GROUP_OPTIONS = [
  { value: "", label: "the whole project" },
  { value: "payload.user_id", label: "the same user" },
  { value: "payload.ip", label: "the same IP address" },
  { value: CUSTOM, label: "a custom field…" },
];
const FIELD_OPTIONS = [
  { value: "payload.ip", label: "IP address (payload.ip)" },
  { value: "payload.user_id", label: "User ID (payload.user_id)" },
  { value: CUSTOM, label: "a custom field…" },
];

function stateFromRule(rule?: DetectionRule): GuidedState {
  const base: GuidedState = {
    kind: "repeated",
    eventType: "",
    threshold: "5",
    windowMinutes: "10",
    severity: "warning",
    groupBy: "",
    field: "payload.ip",
    customGroup: "",
    customField: "",
  };
  if (!rule) return base;
  const c = (rule.config ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const num = (v: unknown, d: string) =>
    typeof v === "number" && Number.isFinite(v) ? String(v) : d;
  const kind: Kind =
    rule.type === "distinct_field_threshold" ? "distinct" : "repeated";
  const groupBy = str(c.group_by);
  const field = str(c.field);
  return {
    ...base,
    kind,
    eventType: str(c.event_type),
    threshold: num(c.threshold, "5"),
    windowMinutes: num(c.window_minutes, "10"),
    severity: ["info", "warning", "critical"].includes(str(c.severity))
      ? str(c.severity)
      : "warning",
    groupBy:
      kind === "repeated"
        ? GROUP_OPTIONS.some((o) => o.value === groupBy)
          ? groupBy
          : groupBy
            ? CUSTOM
            : ""
        : "",
    customGroup: kind === "repeated" && groupBy && !GROUP_OPTIONS.some((o) => o.value === groupBy) ? groupBy : "",
    field:
      kind === "distinct"
        ? FIELD_OPTIONS.some((o) => o.value === field)
          ? field
          : field
            ? CUSTOM
            : "payload.ip"
        : "payload.ip",
    customField: kind === "distinct" && field && !FIELD_OPTIONS.some((o) => o.value === field) ? field : "",
  };
}

/** Build the stored rule type + config JSON from the guided fields. */
function configFromState(s: GuidedState): { type: string; config: Record<string, unknown> } {
  const config: Record<string, unknown> = {
    threshold: Number(s.threshold),
    window_minutes: Number(s.windowMinutes),
    severity: s.severity,
  };
  if (s.eventType.trim()) config.event_type = s.eventType.trim();
  if (s.kind === "repeated") {
    const group = s.groupBy === CUSTOM ? s.customGroup.trim() : s.groupBy;
    if (group) config.group_by = group;
    return { type: "event_threshold", config };
  }
  const field = s.field === CUSTOM ? s.customField.trim() : s.field;
  config.field = field;
  return { type: "distinct_field_threshold", config };
}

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
  const [g, setG] = useState<GuidedState>(() => stateFromRule(rule));
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error" && state.message) alertRef.current?.focus();
    if (state.status === "success") onDone();
  }, [state, onDone]);

  const { type, config } = configFromState(g);
  const set = <K extends keyof GuidedState>(k: K, v: GuidedState[K]) =>
    setG((prev) => ({ ...prev, [k]: v }));

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="project_id" value={projectId} />
      {rule && <input type="hidden" name="rule_id" value={rule.id} />}
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="config" value={JSON.stringify(config)} />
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
      <Select
        id="rule-kind"
        label="What should trigger this rule?"
        value={g.kind}
        onChange={(e) => set("kind", e.target.value as Kind)}
      >
        <option value="repeated">
          Repeated events — too many of the same kind of event
        </option>
        <option value="distinct">
          Many different values — too many distinct values of one field
        </option>
      </Select>

      <Input
        id="rule-event-type"
        name="event_type_display"
        label="Event type"
        hint="The type your app sends, e.g. auth.login_failed. Leave empty to watch all events."
        list="known-event-types"
        value={g.eventType}
        onChange={(e) => set("eventType", e.target.value)}
        maxLength={120}
        error={state.fieldErrors?.config}
      />
      <datalist id="known-event-types">
        {KNOWN_EVENT_TYPES.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>

      {g.kind === "repeated" ? (
        <>
          <div className="flex flex-wrap gap-3">
            <Input
              id="rule-count"
              label="Alert when at least this many events happen"
              type="number"
              min={2}
              max={1000}
              value={g.threshold}
              onChange={(e) => set("threshold", e.target.value)}
              required
            />
            <Input
              id="rule-window"
              label="Within this many minutes"
              type="number"
              min={1}
              max={1440}
              value={g.windowMinutes}
              onChange={(e) => set("windowMinutes", e.target.value)}
              required
            />
          </div>
          <Select
            id="rule-group"
            label="Count events for"
            hint="Choose what must be the same for events to count together."
            value={g.groupBy}
            onChange={(e) => set("groupBy", e.target.value)}
          >
            {GROUP_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          {g.groupBy === CUSTOM && (
            <Input
              id="rule-group-custom"
              label="Field path"
              hint="A dotted path into the event, e.g. payload.user_id or source.ip."
              placeholder="payload.user_id"
              value={g.customGroup}
              onChange={(e) => set("customGroup", e.target.value)}
              maxLength={120}
            />
          )}
        </>
      ) : (
        <>
          <Select
            id="rule-field"
            label="Watch which field?"
            value={g.field}
            onChange={(e) => set("field", e.target.value)}
          >
            {FIELD_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          {g.field === CUSTOM && (
            <Input
              id="rule-field-custom"
              label="Field path"
              hint="A dotted path into the event, e.g. payload.ip or source.user_agent."
              placeholder="payload.ip"
              value={g.customField}
              onChange={(e) => set("customField", e.target.value)}
              maxLength={120}
            />
          )}
          <div className="flex flex-wrap gap-3">
            <Input
              id="rule-distinct-count"
              label="Alert when at least this many different values appear"
              type="number"
              min={2}
              max={1000}
              value={g.threshold}
              onChange={(e) => set("threshold", e.target.value)}
              required
            />
            <Input
              id="rule-distinct-window"
              label="Within this many minutes"
              type="number"
              min={1}
              max={1440}
              value={g.windowMinutes}
              onChange={(e) => set("windowMinutes", e.target.value)}
              required
            />
          </div>
        </>
      )}

      <Select
        id="rule-severity"
        label="Alert severity"
        value={g.severity}
        onChange={(e) => set("severity", e.target.value)}
      >
        {SEVERITY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>

      <label className="flex items-center gap-2 text-sm text-fg">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={rule?.enabled ?? true}
          className="h-4 w-4 accent-[var(--color-accent)]"
        />
        Enabled
      </label>
      <div className="flex flex-wrap gap-3">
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
                <TH>Rule</TH>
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
                  <TD>
                    <span className="font-medium">{r.name}</span>
                    <span className="mt-0.5 block text-[13px] text-muted">
                      {describeRule(r)}
                    </span>
                  </TD>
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
