import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type Severity = "info" | "warning" | "critical";

export interface EventSource {
  [key: string]: unknown;
}

export interface IngestEventInput {
  /** Event type, e.g. "auth.login_failed". 1-120 chars. */
  type: string;
  /** info | warning | critical. */
  severity: Severity;
  /** Structured event data (max ~64KB serialized). */
  payload?: Record<string, unknown>;
  /** Where the event came from, e.g. { provider: "my-app" }. */
  source?: EventSource;
  /** Idempotency key — resubmitting the same key is deduplicated. */
  dedupeKey?: string;
  /** When the event occurred (ISO 8601). Defaults to now. */
  occurredAt?: string;
}

export interface IngestResult {
  eventId: string | null;
  deduplicated: boolean;
}

export interface UserStatusResult {
  externalId: string;
  status: "active" | "banned";
  /** ISO 8601 expiry for temporary bans; null = permanent or not banned. */
  bannedUntil: string | null;
  reason: string | null;
  /** False when the user has never been seen by Cautio. */
  known: boolean;
}

export interface SyncUserInput {
  /** The user id your app uses (sent as user_id in event payloads). */
  externalId: string;
  email?: string;
}

export interface CautioOptions {
  /** Full API key (cau_…). Never hardcode — read from env. */
  apiKey: string;
  /** Override the API base URL (default: https://cautio-web.vercel.app). */
  baseUrl?: string;
  /** Request timeout in ms (default 10000). */
  timeoutMs?: number;
  /** Retries for network errors / 5xx only (default 2). Never retries 4xx. */
  maxRetries?: number;
  /**
   * Sign requests with HMAC-SHA256 (X-Cautio-Timestamp / X-Cautio-Signature).
   * Recommended for production; the server still accepts unsigned requests
   * during migration. Default true.
   */
  signRequests?: boolean;
  /**
   * Timeout for user-status calls in ms (default 2000). Kept short because
   * isBanned/getStatus sit in the login path.
   */
  statusTimeoutMs?: number;
  /**
   * Enforcement mode for isBanned/getStatus. Default false = FAIL OPEN:
   * on any error (timeout, network, 4xx/5xx) the user is treated as not
   * banned and the error is reported via onError. Set true to FAIL CLOSED:
   * errors resolve to a banned status instead.
   */
  failClosed?: boolean;
  /** Called with the CautioError whenever a fail-open status check fails. */
  onError?: (error: CautioError) => void;
}

export class CautioError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "CautioError";
  }
}

const API_KEY_PATTERN = /^cau_[A-Za-z0-9_-]{43}$/;
// Canonical production origin (matches SITE_URL). Override with baseUrl for
// previews/local development.
const DEFAULT_BASE = "https://cautio-web.vercel.app";
const SEVERITIES = new Set(["info", "warning", "critical"]);

function sha256Hex(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}
function hmacHex(secret: string, msg: string): string {
  return createHmac("sha256", secret).update(msg).digest("hex");
}

function validate(input: IngestEventInput): void {
  if (!input || typeof input.type !== "string" || !input.type.trim() || input.type.length > 120) {
    throw new CautioError("type must be a non-empty string up to 120 chars");
  }
  if (!SEVERITIES.has(input.severity)) {
    throw new CautioError("severity must be info, warning or critical");
  }
  if (input.dedupeKey !== undefined && (typeof input.dedupeKey !== "string" || input.dedupeKey.length > 200)) {
    throw new CautioError("dedupeKey must be a string up to 200 chars");
  }
  if (input.occurredAt !== undefined && Number.isNaN(Date.parse(input.occurredAt))) {
    throw new CautioError("occurredAt must be a valid ISO 8601 date");
  }
}

function validateUserId(externalId: string): void {
  if (typeof externalId !== "string" || !externalId.trim() || externalId.length > 200) {
    throw new CautioError("externalId must be a non-empty string up to 200 chars");
  }
}

function parseUserStatus(
  data: {
    external_id?: string;
    status?: string;
    banned_until?: string | null;
    reason?: string | null;
    known?: boolean;
  },
  fallbackId: string,
): UserStatusResult {
  return {
    externalId: data.external_id ?? fallbackId,
    status: data.status === "banned" ? "banned" : "active",
    bannedUntil: data.banned_until ?? null,
    reason: data.reason ?? null,
    known: data.known ?? false,
  };
}

export class Cautio {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly signRequests: boolean;
  private readonly statusTimeoutMs: number;
  private readonly failClosed: boolean;
  private readonly onError?: (error: CautioError) => void;

  constructor(opts: CautioOptions) {
    if (!opts.apiKey || !API_KEY_PATTERN.test(opts.apiKey)) {
      throw new CautioError("apiKey must be a valid Cautio key (cau_…)");
    }
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE).replace(/\/$/, "");
    this.timeoutMs = opts.timeoutMs ?? 10_000;
    this.maxRetries = opts.maxRetries ?? 2;
    this.signRequests = opts.signRequests ?? true;
    this.statusTimeoutMs = opts.statusTimeoutMs ?? 2_000;
    this.failClosed = opts.failClosed ?? false;
    this.onError = opts.onError;
  }

  /** Namespace matching the documented usage: cautio.events.ingest(…). */
  get events(): { ingest: (input: IngestEventInput) => Promise<IngestResult> } {
    return { ingest: (input) => this.ingest(input) };
  }

  /**
   * User moderation namespace: cautio.users.getStatus(…) and
   * cautio.users.sync(…). Status reads fail open by default — see
   * CautioOptions.failClosed / onError.
   */
  get users(): {
    getStatus: (externalId: string) => Promise<UserStatusResult>;
    sync: (input: SyncUserInput) => Promise<UserStatusResult>;
  } {
    return {
      getStatus: (externalId) => this.userStatusSafe(externalId),
      sync: (input) => this.syncUser(input),
    };
  }

  /**
   * Enforcement check for the login path: true when Cautio reports the
   * user as banned. Fails open (returns false) on any error unless
   * failClosed is set, in which case errors return true. Errors are always
   * reported via onError.
   */
  async isBanned(externalId: string): Promise<boolean> {
    const status = await this.userStatusSafe(externalId);
    return status.status === "banned";
  }

  private userStatusFallback(externalId: string): UserStatusResult {
    return {
      externalId,
      status: this.failClosed ? "banned" : "active",
      bannedUntil: null,
      reason: null,
      known: false,
    };
  }

  private async userStatusSafe(externalId: string): Promise<UserStatusResult> {
    try {
      validateUserId(externalId);
      return await this.getUserStatus(externalId);
    } catch (e) {
      const err =
        e instanceof CautioError
          ? e
          : new CautioError(e instanceof Error ? e.message : "Request failed");
      this.onError?.(err);
      return this.userStatusFallback(externalId);
    }
  }

  private async getUserStatus(externalId: string): Promise<UserStatusResult> {
    const res = await this.apiRequest(
      "GET",
      `/v1/users/${encodeURIComponent(externalId.trim())}/status`,
      undefined,
      this.statusTimeoutMs,
    );
    return parseUserStatus(await this.readStatusResponse(res), externalId);
  }

  private async syncUser(input: SyncUserInput): Promise<UserStatusResult> {
    if (!input || typeof input !== "object") {
      throw new CautioError("sync input must be an object");
    }
    validateUserId(input.externalId);
    if (
      input.email !== undefined &&
      (typeof input.email !== "string" || input.email.length > 320)
    ) {
      throw new CautioError("email must be a string up to 320 chars");
    }
    const res = await this.apiRequest(
      "POST",
      "/v1/users/sync",
      {
        external_id: input.externalId.trim(),
        ...(input.email ? { email: input.email.trim() } : {}),
      },
      this.statusTimeoutMs,
    );
    // sync is an explicit developer call — surface failures, don't fail open.
    return parseUserStatus(await this.readStatusResponse(res), input.externalId);
  }

  private async readStatusResponse(res: Response): Promise<{
    external_id?: string;
    status?: string;
    banned_until?: string | null;
    reason?: string | null;
    known?: boolean;
    error?: { code?: string; message?: string };
  }> {
    const data = (await res.json().catch(() => null)) as {
      external_id?: string;
      status?: string;
      banned_until?: string | null;
      reason?: string | null;
      known?: boolean;
      error?: { code?: string; message?: string };
    } | null;
    if (!res.ok || !data || (data.status !== "active" && data.status !== "banned")) {
      throw new CautioError(
        data?.error?.message ?? `Request failed (${res.status})`,
        res.status,
        data?.error?.code,
      );
    }
    return data;
  }

  async ingest(input: IngestEventInput): Promise<IngestResult> {
    validate(input);
    const body = {
      type: input.type.trim(),
      severity: input.severity,
      payload: input.payload ?? {},
      source: input.source ?? {},
      ...(input.dedupeKey ? { dedupe_key: input.dedupeKey } : {}),
      ...(input.occurredAt ? { occurred_at: input.occurredAt } : {}),
    };

    let lastErr: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const res = await this.request("/v1/events", body);
        if (res.status === 202) {
          const data = (await res.json()) as { event_id: string | null; deduplicated?: boolean };
          return { eventId: data.event_id, deduplicated: data.deduplicated ?? data.event_id === null };
        }
        // 4xx is never retried — the request itself is the problem.
        const errBody = await res.json().catch(() => null) as { error?: { code?: string; message?: string } } | null;
        throw new CautioError(
          errBody?.error?.message ?? `Request failed (${res.status})`,
          res.status,
          errBody?.error?.code,
        );
      } catch (e) {
        lastErr = e;
        // Only retry transport failures (incl. timeouts) and 5xx.
        const retryable =
          e instanceof CautioError
            ? e.code === "timeout" ||
              (e.status !== undefined && e.status >= 500)
            : true;
        if (!retryable || attempt === this.maxRetries) break;
        await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
      }
    }
    throw lastErr instanceof Error ? lastErr : new CautioError("Request failed");
  }

  private async request(path: string, body: unknown): Promise<Response> {
    return this.apiRequest("POST", path, body, this.timeoutMs);
  }

  private async apiRequest(
    method: "GET" | "POST",
    path: string,
    body: unknown,
    timeoutMs: number,
  ): Promise<Response> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const raw = body === undefined ? undefined : JSON.stringify(body);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
    };
    if (this.signRequests && method === "POST") {
      const ts = Math.floor(Date.now() / 1000);
      headers["X-Cautio-Timestamp"] = String(ts);
      headers["X-Cautio-Signature"] = hmacHex(
        this.apiKey,
        `POST\n${path}\n${ts}\n${sha256Hex(raw ?? "")}`,
      );
    }
    try {
      return await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: raw,
        signal: ctrl.signal,
      });
    } catch (e) {
      if (ctrl.signal.aborted || (e instanceof Error && e.name === "AbortError")) {
        throw new CautioError("Request timed out", undefined, "timeout");
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
}

export { Cautio as default };

// --- Webhook signature verification -----------------------------------------
// Cautio signs webhook deliveries with HMAC-SHA256 over
// "POST\n/webhook\n<unixSeconds>\n<sha256hex(rawBody)>" using the webhook's
// signing secret (whsec_…). Headers sent: X-Cautio-Timestamp,
// X-Cautio-Signature, X-Cautio-Event.


export const WEBHOOK_TOLERANCE_SECONDS = 300;

export function verifyWebhookSignature(opts: {
  secret: string;
  timestamp: string | number;
  signature: string;
  rawBody: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): boolean {
  const ts = Number(opts.timestamp);
  if (!Number.isInteger(ts) || ts <= 0) return false;
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const tol = opts.toleranceSeconds ?? WEBHOOK_TOLERANCE_SECONDS;
  if (Math.abs(now - ts) > tol) return false;
  const canonical = `POST\n/webhook\n${ts}\n${sha256Hex(opts.rawBody)}`;
  const expected = hmacHex(opts.secret, canonical);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(opts.signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
