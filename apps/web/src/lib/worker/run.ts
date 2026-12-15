// Shared event-processing worker core. Used by scripts/process-events.ts
// (manual/CLI) and app/api/internal/worker (Vercel Cron). All Supabase access
// is via the service key supplied by the caller; nothing is stored here.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  evaluateRule,
  extractField,
  parseRuleConfig,
  type DetectionRuleLike,
  type SecurityEventLike,
} from "../detection/evaluate.ts";
import { isAllowedWebhookUrl, isPublicIp } from "../notifications/webhook-url.ts";
import { signPayload } from "../api/signing.ts";
import { sendSmtpMail } from "../notifications/smtp.ts";

export interface WorkerOptions {
  supabaseUrl: string;
  serviceKey: string;
  batchSize?: number;
  maxBatches?: number;
  /** Stop claiming new batches after this many ms (cron time budget). */
  timeBudgetMs?: number;
  /** When true, run bounded retention purges after event processing. */
  retentionApply?: boolean;
  /** Restrict claiming to one project's pending events (inline processing). */
  projectId?: string;
  /** Write a worker_runs row. Disable for high-frequency inline runs. */
  recordRun?: boolean;
  log?: (msg: string) => void;
}

export interface WorkerStats {
  claimed: number;
  processed: number;
  failed: number;
  alerts: number;
  notificationsSent: number;
  notificationsFailed: number;
  batches: number;
  durationMs: number;
  error?: string;
}

interface EventRow extends SecurityEventLike {
  id: string;
  org_id: string;
  project_id: string;
}

interface CreatedAlert {
  id: string;
  org_id: string;
  project_id: string;
  severity: string;
  title: string;
  message: string;
}

const SEVERITY_RANK: Record<string, number> = { info: 0, warning: 1, critical: 2 };

// Resolve alert email recipients: org members filtered by their per-user
// preferences, falling back to CAUTIO_ALERT_EMAIL_TO when member lookup is
// unavailable. Capped to bound send cost.
async function emailRecipients(
  client: Client,
  alert: { org_id: string; project_id: string; severity: string },
  supabaseUrl: string,
  serviceKey: string,
): Promise<string[]> {
  const rank = SEVERITY_RANK[alert.severity] ?? 0;
  try {
    const members = await client.rest<{ user_id: string }[]>(
      `org_members?org_id=eq.${alert.org_id}&select=user_id`,
    );
    const userIds = (members ?? []).map((m) => m.user_id);
    if (userIds.length === 0) return [];

    const prefs = await client.rest<
      { user_id: string; email_enabled: boolean; min_severity: string }[]
    >(
      `user_notification_preferences?project_id=eq.${alert.project_id}` +
        `&select=user_id,email_enabled,min_severity`,
    );
    const prefByUser = new Map((prefs ?? []).map((p) => [p.user_id, p]));
    const eligible = new Set(
      userIds.filter((id) => {
        const p = prefByUser.get(id);
        if (p && !p.email_enabled) return false;
        const minRank = SEVERITY_RANK[p?.min_severity ?? "warning"] ?? 1;
        return rank >= minRank;
      }),
    );
    if (eligible.size === 0) return [];

    // Member emails live in auth.users — fetch via the admin API (service
    // key only, server-side). One paginated call covers beta scale.
    const res = await fetch(`${supabaseUrl}/auth/v1/admin/users?per_page=1000`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { users?: { id: string; email?: string }[] };
    return (data.users ?? [])
      .filter((u) => eligible.has(u.id) && u.email)
      .map((u) => u.email!)
      .slice(0, 20);
  } catch {
    return [];
  }
}


function headers(serviceKey: string) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };
}

function makeClient(url: string, serviceKey: string) {
  const base = `${url}/rest/v1`;
  const h = headers(serviceKey);
  return {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      const res = await fetch(`${base}/rpc/${fn}`, {
        method: "POST",
        headers: h,
        body: JSON.stringify(args),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`${fn} -> ${res.status}: ${text.slice(0, 300)}`);
      return (text ? JSON.parse(text) : null) as T;
    },
    async rest<T>(
      pathQuery: string,
      init?: { method?: string; body?: unknown; prefer?: string },
    ): Promise<T> {
      const res = await fetch(`${base}/${pathQuery}`, {
        method: init?.method ?? "GET",
        headers: {
          ...h,
          ...(init?.prefer ? { Prefer: init.prefer } : {}),
          ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      });
      if (!res.ok) throw new Error(`rest ${pathQuery} -> ${res.status}`);
      const text = await res.text();
      return (text ? JSON.parse(text) : null) as T;
    },
    async insertAlert(alert: {
      org_id: string;
      project_id: string;
      rule_id: string;
      event_id: string;
      severity: string;
      title: string;
      message: string;
    }): Promise<string | null> {
      const res = await fetch(`${base}/alerts`, {
        method: "POST",
        headers: { ...h, Prefer: "return=representation" },
        body: JSON.stringify(alert),
      });
      if (res.status === 409) return null; // dedupe: (event_id, rule_id)
      if (!res.ok) throw new Error(`insert alert -> ${res.status}`);
      const rows = (await res.json()) as { id: string }[];
      return rows[0]?.id ?? null;
    },
    async patch(pathQuery: string, body: unknown): Promise<void> {
      const res = await fetch(`${base}/${pathQuery}`, {
        method: "PATCH",
        headers: h,
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`patch ${pathQuery} -> ${res.status}`);
    },
    async insert(pathQuery: string, body: unknown, prefer = "return=minimal"): Promise<unknown> {
      const res = await fetch(`${base}/${pathQuery}`, {
        method: "POST",
        headers: { ...h, Prefer: prefer },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`insert ${pathQuery} -> ${res.status}`);
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    },
  };
}

type Client = ReturnType<typeof makeClient>;

interface WindowRow {
  id: string;
  type: string;
  occurred_at: string;
  source: unknown;
  payload: unknown;
}

// Prefetch window rows once per (rule, event-type) per project batch instead
// of one REST query per event per rule — the main throughput bottleneck.
// Rows span [earliest event − window, latest event]; per-event windows are
// then filtered in memory. Capped at 20k rows per query.
async function prefetchRuleRows(
  client: Client,
  projectId: string,
  rules: DetectionRuleLike[],
  events: EventRow[],
): Promise<Map<string, WindowRow[]>> {
  const out = new Map<string, WindowRow[]>();
  const eventTypes = [...new Set(events.map((e) => e.type))];
  for (const rule of rules) {
    const cfg = parseRuleConfig(rule.type, rule.config);
    if (!cfg.ok) continue;
    const types = cfg.eventType ? [cfg.eventType] : eventTypes;
    for (const t of types) {
      const relevant = events.filter(
        (e) => (cfg.eventType ? true : e.type === t),
      );
      if (relevant.length === 0) continue;
      const times = relevant.map((e) => new Date(e.occurred_at).getTime());
      const minT = new Date(Math.min(...times) - cfg.windowMinutes * 60_000);
      // +1ms: toISOString() truncates to ms while timestamptz stores µs —
      // without the pad the newest event's own row is excluded by lte.
      const maxT = new Date(Math.max(...times) + 1);
      const rows = await client.rest<WindowRow[]>(
        `security_events?project_id=eq.${projectId}` +
          `&type=eq.${encodeURIComponent(t)}` +
          `&occurred_at=gte.${minT.toISOString()}` +
          `&occurred_at=lte.${maxT.toISOString()}` +
          `&select=id,type,occurred_at,source,payload&limit=20000`,
      );
      out.set(`${rule.id}|${t}`, rows ?? []);
    }
  }
  return out;
}

function windowStats(
  rows: WindowRow[],
  event: EventRow,
  windowMinutes: number,
  field: string | null,
  groupField: string | null = null,
): { typeCount: number; distinctCount: number; maxGroupCount: number } {
  const t = new Date(event.occurred_at).getTime();
  const lo = t - windowMinutes * 60_000;
  const inWindow = rows.filter((r) => {
    const rt = new Date(r.occurred_at).getTime();
    return rt <= t && rt >= lo;
  });
  let distinctCount = 0;
  if (field) {
    const values = new Set<string>();
    for (const r of inWindow) {
      const fake: SecurityEventLike = {
        id: event.id,
        project_id: event.project_id,
        type: event.type,
        severity: event.severity,
        occurred_at: event.occurred_at,
        source: (r.source ?? {}) as Record<string, unknown>,
        payload: (r.payload ?? {}) as Record<string, unknown>,
      };
      const v = extractField(fake, field);
      if (v != null) values.add(v);
    }
    distinctCount = values.size;
  }
  // Per-group counting for event_threshold + group_by: events missing the
  // group field are skipped (they cannot form a "same X" cluster).
  let maxGroupCount = 0;
  if (groupField) {
    const groups = new Map<string, number>();
    for (const r of inWindow) {
      const fake: SecurityEventLike = {
        id: event.id,
        project_id: event.project_id,
        type: event.type,
        severity: event.severity,
        occurred_at: event.occurred_at,
        source: (r.source ?? {}) as Record<string, unknown>,
        payload: (r.payload ?? {}) as Record<string, unknown>,
      };
      const v = extractField(fake, groupField);
      if (v == null) continue;
      groups.set(v, (groups.get(v) ?? 0) + 1);
    }
    for (const n of groups.values()) {
      if (n > maxGroupCount) maxGroupCount = n;
    }
  }
  return { typeCount: inWindow.length, distinctCount, maxGroupCount };
}

async function processEvent(
  client: Client,
  event: EventRow,
  rules: DetectionRuleLike[],
  rowsByRule: Map<string, WindowRow[]>,
): Promise<CreatedAlert[]> {
  const created: CreatedAlert[] = [];
  for (const rule of rules) {
    const cfg = parseRuleConfig(rule.type, rule.config);
    if (!cfg.ok) continue;
    const key = `${rule.id}|${cfg.eventType ?? event.type}`;
    const rows = rowsByRule.get(key) ?? [];
    const stats = windowStats(
      rows,
      event,
      cfg.windowMinutes,
      cfg.kind === "distinct_field_threshold" ? cfg.field! : null,
      cfg.kind === "event_threshold" ? (cfg.groupBy ?? null) : null,
    );

    const match = evaluateRule(rule, event, stats);
    if (!match) continue;
    const alertId = await client.insertAlert({
      org_id: event.org_id,
      project_id: event.project_id,
      rule_id: match.ruleId,
      event_id: event.id,
      severity: match.severity,
      title: match.title,
      message: match.message,
    });
    if (alertId) {
      created.push({
        id: alertId,
        org_id: event.org_id,
        project_id: event.project_id,
        severity: match.severity,
        title: match.title,
        message: match.message,
      });
    }
  }
  return created;
}

// --- Notification delivery -------------------------------------------------

interface WebhookRow {
  id: string;
  url: string;
  secret: string;
  events: string[];
  enabled?: boolean;
}

interface PrefRow {
  email_enabled: boolean;
  min_severity: string;
}

async function resolvePublicIps(hostname: string): Promise<string[]> {
  const host = hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return [host];
  const results = await lookup(host, { all: true });
  return results.map((r) => r.address);
}

async function deliverWebhook(
  hook: WebhookRow,
  alert: CreatedAlert,
): Promise<{ ok: boolean; code?: number; error?: string }> {
  if (!isAllowedWebhookUrl(hook.url)) {
    return { ok: false, error: "blocked_url" };
  }
  try {
    const ips = await resolvePublicIps(new URL(hook.url).hostname);
    if (ips.length === 0 || ips.some((ip) => !isPublicIp(ip))) {
      return { ok: false, error: "blocked_resolution" };
    }
  } catch {
    return { ok: false, error: "dns_failed" };
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    id: `evt_${alert.id}`,
    type: "alert.created",
    created_at: new Date().toISOString(),
    data: {
      alert_id: alert.id,
      project_id: alert.project_id,
      severity: alert.severity,
      title: alert.title,
      message: alert.message,
    },
  });
  const signature = signPayload(
    hook.secret,
    `POST\n/webhook\n${timestamp}\n${await sha256Hex(body)}`,
  );

  try {
    const res = await fetch(hook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Cautio-Event": "alert.created",
        "X-Cautio-Timestamp": String(timestamp),
        "X-Cautio-Signature": signature,
      },
      body,
      signal: AbortSignal.timeout(10_000),
      redirect: "error",
    });
    return res.ok
      ? { ok: true, code: res.status }
      : { ok: false, code: res.status, error: `http_${res.status}` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "fetch_failed" };
  }
}

async function sha256Hex(s: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(s).digest("hex");
}

const MAX_NOTIFY_ATTEMPTS = 5;

// Enqueue deliveries for newly created alerts, then drain pending deliveries
// (including retries from earlier runs).
async function processNotifications(
  client: Client,
  alerts: CreatedAlert[],
  stats: WorkerStats,
  supabaseUrl: string,
  serviceKey: string,
): Promise<void> {
  // Email channel only exists when SMTP is configured. Without it we must
  // not create email deliveries at all, and any leftover pending email rows
  // are finalized as 'skipped' rather than retried into smtp_not_configured.
  const emailEnabled = Boolean(
    process.env.CAUTIO_SMTP_URL && process.env.CAUTIO_EMAIL_FROM,
  );

  // 1. Enqueue: for each alert, matching enabled webhooks + email pref.
  for (const alert of alerts) {
    try {
      const hooks = await client.rest<WebhookRow[]>(
        `webhooks?project_id=eq.${alert.project_id}&enabled=eq.true` +
          `&events=cs.{alert.created}&select=id,url,secret,events`,
      );
      const prefs = (
        await client.rest<PrefRow[]>(
          `notification_preferences?project_id=eq.${alert.project_id}&select=email_enabled,min_severity`,
        )
      )[0];

      const rows: Record<string, unknown>[] = [];
      for (const hook of hooks ?? []) {
        rows.push({
          org_id: alert.org_id,
          project_id: alert.project_id,
          alert_id: alert.id,
          webhook_id: hook.id,
          channel: "webhook",
        });
      }
      if (prefs?.email_enabled && emailEnabled) {
        const rank = SEVERITY_RANK[alert.severity] ?? 0;
        const minRank = SEVERITY_RANK[prefs.min_severity] ?? 1;
        if (rank >= minRank) {
          rows.push({
            org_id: alert.org_id,
            project_id: alert.project_id,
            alert_id: alert.id,
            webhook_id: null,
            channel: "email",
          });
        }
      }
      if (rows.length) {
        await client.insert("notification_deliveries", rows);
      }
    } catch (e) {
      stats.notificationsFailed += 1;
      console.error(`notify enqueue failed for alert ${alert.id}:`, e);
    }
  }

  // 2. Drain pending/failed deliveries (bounded retries across runs).
  //    Each delivery is claimed atomically (status -> 'sending') before
  //    sending, so overlapping workers can't double-deliver. Claims stale
  //    for >2min (crashed worker) become claimable again.
  const staleBefore = new Date(Date.now() - 120_000).toISOString();
  const pending = await client.rest<
    { id: string; channel: string; attempts: number; webhook_id: string | null; alert_id: string | null }[]
  >(
    `notification_deliveries?or=(status.in.(pending,failed),and(status.eq.sending,claimed_at.lt.${staleBefore}))` +
      `&attempts=lt.${MAX_NOTIFY_ATTEMPTS}` +
      `&order=created_at.asc&limit=50&select=id,channel,attempts,webhook_id,alert_id`,
  );

  for (const d of pending ?? []) {
    // CAS claim: only succeeds if the row still matches the claimable set.
    const claimed = await client.rest<{ id: string }[]>(
      `notification_deliveries?id=eq.${d.id}` +
        `&or=(status.in.(pending,failed),and(status.eq.sending,claimed_at.lt.${staleBefore}))` +
        `&select=id`,
      { method: "PATCH", body: { status: "sending", claimed_at: new Date().toISOString(), attempts: d.attempts + 1 }, prefer: "return=representation" },
    );
    if (!claimed || claimed.length === 0) continue; // another worker took it
    const attempts = d.attempts + 1;
    let result: { ok: boolean; code?: number; error?: string };
    try {
      if (d.channel === "webhook" && d.webhook_id) {
        const hooks = await client.rest<WebhookRow[]>(
          `webhooks?id=eq.${d.webhook_id}&select=id,url,secret,events,enabled`,
        );
        const alertRows = d.alert_id
          ? await client.rest<CreatedAlert[]>(
              `alerts?id=eq.${d.alert_id}&select=id,org_id,project_id,severity,title,message`,
            )
          : [];
        const hook = hooks?.[0];
        const alert = alertRows?.[0];
        if (!hook || hook.enabled === false || !alert) {
          result = { ok: false, error: "target_missing" };
        } else if (!isAllowedWebhookUrl(hook.url)) {
          result = { ok: false, error: "blocked_url" };
        } else {
          result = await deliverWebhook(hook, alert);
        }
      } else if (d.channel === "email") {
        result = emailEnabled
          ? await deliverEmail(client, d.alert_id, supabaseUrl, serviceKey)
          : { ok: false, error: "email_disabled" };
      } else {
        result = { ok: false, error: "unknown_channel" };
      }
    } catch (e) {
      result = { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "error" };
    }

    const dead = !result.ok && attempts >= MAX_NOTIFY_ATTEMPTS;
    const skipped = result.error === "email_disabled";
    // attempts was already incremented by the CAS claim; just finalize.
    await client.patch(`notification_deliveries?id=eq.${d.id}`, {
      status: result.ok ? "sent" : skipped ? "skipped" : dead ? "failed" : "pending",
      claimed_at: null,
      last_error: result.ok ? null : (result.error ?? "failed").slice(0, 500),
      response_code: result.code ?? null,
      sent_at: result.ok ? new Date().toISOString() : null,
    });
    if (result.ok) stats.notificationsSent += 1;
    else if (!skipped) stats.notificationsFailed += 1;
  }
}

async function deliverEmail(
  client: Client,
  alertId: string | null,
  supabaseUrl: string,
  serviceKey: string,
): Promise<{ ok: boolean; code?: number; error?: string }> {
  const smtpUrl = process.env.CAUTIO_SMTP_URL;
  const from = process.env.CAUTIO_EMAIL_FROM;
  if (!smtpUrl || !from) {
    return { ok: false, error: "smtp_not_configured" };
  }
  if (!alertId) return { ok: false, error: "no_alert" };
  const alerts = await client.rest<CreatedAlert[]>(
    `alerts?id=eq.${alertId}&select=id,org_id,project_id,severity,title,message`,
  );
  const alert = alerts?.[0];
  if (!alert) return { ok: false, error: "alert_missing" };

  // Recipients: org members honoring per-user prefs; ops fallback.
  let recipients = await emailRecipients(client, alert, supabaseUrl, serviceKey);
  if (recipients.length === 0) {
    const ops = process.env.CAUTIO_ALERT_EMAIL_TO;
    if (ops) recipients = [ops];
  }
  if (recipients.length === 0) return { ok: false, error: "no_recipients" };

  let sent = 0;
  let lastErr = "";
  for (const to of recipients) {
    try {
      await sendSmtpMail(smtpUrl, {
        from,
        to,
        subject: `[Cautio] ${alert.severity}: ${alert.title}`,
        text: `${alert.message}\n\nAlert ${alert.id} (project ${alert.project_id})`,
      });
      sent += 1;
    } catch (e) {
      lastErr = e instanceof Error ? e.message.slice(0, 200) : "smtp_failed";
    }
  }
  return sent > 0
    ? { ok: true }
    : { ok: false, error: lastErr || "smtp_failed" };
}

// --- Main loop -------------------------------------------------------------

export async function runWorker(opts: WorkerOptions): Promise<WorkerStats> {
  const batch = Math.min(Math.max(opts.batchSize ?? 50, 1), 500);
  const maxBatches = Math.min(Math.max(opts.maxBatches ?? 20, 1), 100);
  const budget = opts.timeBudgetMs ?? 50_000;
  const log = opts.log ?? (() => {});
  const started = Date.now();
  const client = makeClient(opts.supabaseUrl, opts.serviceKey);
  const stats: WorkerStats = {
    claimed: 0, processed: 0, failed: 0, alerts: 0,
    notificationsSent: 0, notificationsFailed: 0, batches: 0,
    durationMs: 0,
  };
  const createdAlerts: CreatedAlert[] = [];

  try {
    for (let i = 0; i < maxBatches; i++) {
      if (Date.now() - started > budget) break;
      const events = await client.rpc<EventRow[]>("claim_security_events", {
        p_limit: batch,
        p_project_id: opts.projectId ?? null,
      });
      if (!events || events.length === 0) break;
      stats.claimed += events.length;
      stats.batches += 1;

      const projectIds = [...new Set(events.map((e) => e.project_id))];
      const ruleRows = await client.rest<DetectionRuleLike[]>(
        `detection_rules?project_id=in.(${projectIds.map((p) => `"${p}"`).join(",")})` +
          `&enabled=eq.true&select=id,project_id,name,type,config,enabled`,
      );
      const rulesByProject = new Map<string, DetectionRuleLike[]>();
      for (const r of ruleRows ?? []) {
        if (!r.project_id) continue;
        const list = rulesByProject.get(r.project_id) ?? [];
        list.push(r);
        rulesByProject.set(r.project_id, list);
      }

      // Collect per-event outcomes, then complete the whole batch in one
      // RPC — this was the throughput bottleneck (one REST call per event).
      // Window stats are prefetched once per (project, rule, type) per batch.
      const results: { id: string; status: string; error?: string }[] = [];
      const byProject = new Map<string, EventRow[]>();
      for (const e of events) {
        const list = byProject.get(e.project_id) ?? [];
        list.push(e);
        byProject.set(e.project_id, list);
      }
      const rowsCache = new Map<string, Map<string, WindowRow[]>>();
      for (const [pid, evs] of byProject) {
        rowsCache.set(
          pid,
          await prefetchRuleRows(client, pid, rulesByProject.get(pid) ?? [], evs),
        );
      }
      for (const event of events) {
        try {
          const alerts = await processEvent(
            client,
            event,
            rulesByProject.get(event.project_id) ?? [],
            rowsCache.get(event.project_id) ?? new Map(),
          );
          createdAlerts.push(...alerts);
          stats.alerts += alerts.length;
          results.push({ id: event.id, status: "processed" });
          stats.processed += 1;
        } catch (e) {
          stats.failed += 1;
          const msg = e instanceof Error ? e.message.slice(0, 500) : "unknown";
          results.push({ id: event.id, status: "failed", error: msg });
          log(`event ${event.id} failed: ${msg}`);
        }
      }
      try {
        await client.rpc("complete_events_batch", { p_results: results });
      } catch (e) {
        // Fall back to per-event completion so nothing is lost.
        log(`batch complete failed (${e instanceof Error ? e.message : e}); per-event fallback`);
        for (const r of results) {
          try {
            await client.rpc("complete_event_processing", {
              p_event_id: r.id,
              p_status: r.status,
              p_error: r.error,
            });
          } catch {
            /* stale-claim reclaim will retry */
          }
        }
      }
      log(`batch ${stats.batches}: claimed ${events.length}, processed ${stats.processed}, alerts ${stats.alerts}`);
    }

    // Notifications: enqueue for new alerts, then drain pending deliveries.
    await processNotifications(client, createdAlerts, stats, opts.supabaseUrl, opts.serviceKey);

    // Retention: bounded purges per project. Only runs when explicitly
    // enabled (CAUTIO_RETENTION_APPLY=true) — destructive, so opt-in.
    if (opts.retentionApply) {
      try {
        const projects = await client.rest<{ id: string; name: string }[]>(
          "projects?select=id,name&limit=500",
        );
        for (const p of projects ?? []) {
          const r = await client.rpc<{ affected: number }>(
            "purge_project_events",
            { p_project_id: p.id, p_dry_run: false, p_limit: 500 },
          );
          if (r.affected > 0) log(`retention: ${p.name} purged ${r.affected}`);
        }
      } catch (e) {
        log(`retention failed: ${e instanceof Error ? e.message : e}`);
      }
    }
  } catch (e) {
    stats.error = e instanceof Error ? e.message.slice(0, 500) : "worker_error";
  } finally {
    stats.durationMs = Date.now() - started;
    if (opts.recordRun !== false) {
      try {
        await client.insert("worker_runs", {
        started_at: new Date(started).toISOString(),
        finished_at: new Date().toISOString(),
        claimed: stats.claimed,
        processed: stats.processed,
        failed: stats.failed,
        alerts: stats.alerts,
        notifications_sent: stats.notificationsSent,
        notifications_failed: stats.notificationsFailed,
        error: stats.error ?? null,
        });
      } catch {
        /* monitoring must never break processing */
      }
    }
  }
  return stats;
}
