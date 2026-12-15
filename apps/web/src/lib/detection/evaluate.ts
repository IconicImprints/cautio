// Detection rule evaluation — pure functions, no I/O, no user code.
// Rule configs are validated structured JSON; nothing is ever executed.
// Shared by unit tests and the processing worker.

export interface SecurityEventLike {
  id: string;
  project_id: string;
  type: string;
  severity: string;
  occurred_at: string;
  source: Record<string, unknown>;
  payload: Record<string, unknown>;
}

export interface DetectionRuleLike {
  id: string;
  project_id: string | null;
  name: string;
  type: string;
  config: Record<string, unknown>;
  enabled: boolean;
}

export interface RuleMatch {
  ruleId: string;
  ruleName: string;
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
}

export interface WindowStats {
  /** Count of events matching the rule's event_type in the window. */
  typeCount: number;
  /** Distinct values of the configured field in the window (0 if n/a). */
  distinctCount: number;
  /** Largest per-group count when the rule sets group_by (0 if n/a). */
  maxGroupCount: number;
}

const SEVERITIES = new Set(["info", "warning", "critical"]);

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(Math.max(n, min), max);
}

/**
 * Supported rule types:
 *
 * - `event_threshold`: fires when `threshold` events of `event_type`
 *   (default: the incoming event's own type) occur within
 *   `window_minutes`. Config: { event_type?, window_minutes?, threshold?,
 *   severity?, group_by? }. Covers repeated failed logins and excessive
 *   request activity (use the relevant event_type). When `group_by` is a
 *   dotted path into source/payload (e.g. "payload.ip"), the threshold is
 *   evaluated per distinct group value — the rule fires when any single
 *   group reaches `threshold` (same user / same IP), not project-wide.
 *
 * - `distinct_field_threshold`: fires when `threshold` DISTINCT values of
 *   `field` (a dotted path into source/payload, e.g. "source.ip" or
 *   "payload.user_id") appear for `event_type` within `window_minutes`.
 *   Covers suspicious login patterns / unusual auth activity.
 *   Config: { event_type?, field, window_minutes?, threshold?, severity? }.
 *
 * `severity` maps info|warning|critical (default: warning).
 * `window_minutes` is clamped 1..1440, `threshold` 2..10000.
 */
export function parseRuleConfig(
  type: string,
  config: Record<string, unknown>,
):
  | {
      ok: true;
      kind: "event_threshold" | "distinct_field_threshold";
      eventType?: string;
      field?: string;
      groupBy?: string;
      windowMinutes: number;
      threshold: number;
      severity: "info" | "warning" | "critical";
    }
  | { ok: false; reason: string } {
  const sev = str(config.severity);
  const severity = (
    SEVERITIES.has(sev ?? "") ? sev : "warning"
  ) as "info" | "warning" | "critical";
  const windowMinutes = num(config.window_minutes, 15, 1, 1440);
  const threshold = num(config.threshold, 5, 2, 10000);
  const eventType = str(config.event_type);

  if (type === "event_threshold") {
    const groupBy = str(config.group_by);
    if (
      groupBy !== undefined &&
      (!/^[a-zA-Z0-9_.]{1,120}$/.test(groupBy) ||
        !/^(source|payload)\./.test(groupBy))
    ) {
      return { ok: false, reason: "group_by must be a source./payload. dotted path" };
    }
    return {
      ok: true,
      kind: "event_threshold",
      eventType,
      groupBy,
      windowMinutes,
      threshold,
      severity,
    };
  }
  if (type === "distinct_field_threshold") {
    const field = str(config.field);
    if (!field || !/^[a-zA-Z0-9_.]{1,120}$/.test(field)) {
      return { ok: false, reason: "field must be a dotted path (a-z, 0-9, _ .)" };
    }
    return {
      ok: true,
      kind: "distinct_field_threshold",
      eventType,
      field,
      windowMinutes,
      threshold,
      severity,
    };
  }
  return { ok: false, reason: `unsupported rule type '${type}'` };
}

function getPath(obj: Record<string, unknown>, path: string): unknown {
  let cur: unknown = obj;
  for (const part of path.split(".")) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Does the event itself match the rule's event_type filter? */
export function eventMatchesType(
  event: SecurityEventLike,
  cfg: { eventType?: string },
): boolean {
  return !cfg.eventType || event.type === cfg.eventType;
}

/**
 * Evaluate one event against already-fetched window stats.
 * `stats` must be computed by the caller over the rule's window.
 */
export function evaluateRule(
  rule: DetectionRuleLike,
  event: SecurityEventLike,
  stats: WindowStats,
): RuleMatch | null {
  if (!rule.enabled) return null;
  const cfg = parseRuleConfig(rule.type, rule.config);
  if (!cfg.ok) return null;
  if (!eventMatchesType(event, cfg)) return null;

  const matched =
    cfg.kind === "event_threshold"
      ? cfg.groupBy
        ? stats.maxGroupCount >= cfg.threshold
        : stats.typeCount >= cfg.threshold
      : stats.distinctCount >= cfg.threshold;
  if (!matched) return null;

  const unit =
    cfg.kind === "event_threshold"
      ? cfg.groupBy
        ? `events for the same ${cfg.groupBy}`
        : "matching events"
      : "distinct values";
  const count =
    cfg.kind === "event_threshold" && cfg.groupBy
      ? stats.maxGroupCount
      : cfg.kind === "event_threshold"
        ? stats.typeCount
        : stats.distinctCount;
  return {
    ruleId: rule.id,
    ruleName: rule.name,
    severity: cfg.severity,
    title: `${rule.name}: threshold reached`,
    message: `${count} ${unit} in ${cfg.windowMinutes}m window (threshold ${cfg.threshold}) for event ${event.type}.`,
  };
}

/** Extract the field value used for distinct counting. */
export function extractField(
  event: SecurityEventLike,
  field: string,
): string | null {
  const [root, ...rest] = field.split(".");
  const base =
    root === "source" ? event.source : root === "payload" ? event.payload : null;
  if (!base) return null;
  const v = rest.length ? getPath(base, rest.join(".")) : undefined;
  if (v == null) return null;
  return typeof v === "object" ? JSON.stringify(v) : String(v);
}
