import { describe, expect, it, vi, afterEach } from "vitest";
import { Cautio, CautioError } from "../src/index";

const KEY = `cau_${"a".repeat(43)}`;

function mockFetch(status: number, body: unknown = {}) {
  return vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("Cautio SDK", () => {
  it("rejects invalid api keys and inputs", async () => {
    expect(() => new Cautio({ apiKey: "nope" })).toThrow(CautioError);
    const c = new Cautio({ apiKey: KEY });
    await expect(c.ingest({ type: "", severity: "info" } as never)).rejects.toThrow();
    await expect(
      c.ingest({ type: "x", severity: "fatal" as never }),
    ).rejects.toThrow(CautioError);
  });

  it("posts a well-formed event and returns the id", async () => {
    const f = mockFetch(202, { event_id: "evt-1", deduplicated: false });
    vi.stubGlobal("fetch", f);
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test" });
    const r = await c.ingest({
      type: "auth.login_failed",
      severity: "warning",
      payload: { reason: "bad" },
      source: { provider: "app" },
      dedupeKey: "d1",
    });
    expect(r).toEqual({ eventId: "evt-1", deduplicated: false });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("http://x.test/v1/events");
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: `Bearer ${KEY}`,
    });
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent).toMatchObject({
      type: "auth.login_failed",
      severity: "warning",
      dedupe_key: "d1",
    });
  });

  it("does not retry 4xx but retries 5xx", async () => {
    const c401 = new Cautio({ apiKey: KEY, baseUrl: "http://x.test", maxRetries: 2 });
    const f401 = mockFetch(401, { error: { code: "unauthorized", message: "Invalid API key." } });
    vi.stubGlobal("fetch", f401);
    await expect(c401.ingest({ type: "t", severity: "info" })).rejects.toThrow(
      CautioError,
    );
    expect(f401).toHaveBeenCalledTimes(1);

    const f500 = mockFetch(500, {});
    vi.stubGlobal("fetch", f500);
    const c500 = new Cautio({ apiKey: KEY, baseUrl: "http://x.test", maxRetries: 1 });
    await expect(c500.ingest({ type: "t", severity: "info" })).rejects.toThrow();
    expect(f500).toHaveBeenCalledTimes(2);
  });

  it("wraps timeouts in CautioError with code 'timeout'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const e = new Error("aborted");
            e.name = "AbortError";
            reject(e);
          });
        }),
      ),
    );
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test", timeoutMs: 20, maxRetries: 0 });
    await expect(c.ingest({ type: "t", severity: "info" })).rejects.toMatchObject({
      name: "CautioError",
      code: "timeout",
    });
  });

  it("reports deduplicated responses", async () => {
    vi.stubGlobal("fetch", mockFetch(202, { event_id: null, deduplicated: true }));
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test" });
    const r = await c.ingest({ type: "t", severity: "info" });
    expect(r).toEqual({ eventId: null, deduplicated: true });
  });
});

describe("request signing", () => {
  it("sends X-Cautio-Timestamp and a valid X-Cautio-Signature by default", async () => {
    const f = mockFetch(202, { event_id: "e1" });
    vi.stubGlobal("fetch", f);
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test" });
    await c.ingest({ type: "t", severity: "info" });
    const headers = (f.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-Cautio-Timestamp"]).toMatch(/^\d+$/);
    expect(headers["X-Cautio-Signature"]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("can disable signing", async () => {
    const f = mockFetch(202, { event_id: "e1" });
    vi.stubGlobal("fetch", f);
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test", signRequests: false });
    await c.ingest({ type: "t", severity: "info" });
    const headers = (f.mock.calls[0]![1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-Cautio-Signature"]).toBeUndefined();
  });
});

describe("user status", () => {
  const BANNED = {
    external_id: "u-1",
    status: "banned",
    banned_until: null,
    reason: "spam",
    known: true,
  };
  const ACTIVE = {
    external_id: "u-2",
    status: "active",
    banned_until: null,
    reason: null,
    known: false,
  };

  it("isBanned returns true for a banned user and false for active/unknown", async () => {
    vi.stubGlobal("fetch", mockFetch(200, BANNED));
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test" });
    expect(await c.isBanned("u-1")).toBe(true);

    vi.stubGlobal("fetch", mockFetch(200, ACTIVE));
    expect(await c.isBanned("u-2")).toBe(false);
  });

  it("users.getStatus maps the API shape and encodes the id", async () => {
    const f = mockFetch(200, BANNED);
    vi.stubGlobal("fetch", f);
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test" });
    const s = await c.users.getStatus("u/1 x");
    expect(s).toEqual({
      externalId: "u-1",
      status: "banned",
      bannedUntil: null,
      reason: "spam",
      known: true,
    });
    expect(f.mock.calls[0]![0]).toBe(
      "http://x.test/v1/users/u%2F1%20x/status",
    );
    expect((f.mock.calls[0]![1] as RequestInit).method).toBe("GET");
  });

  it("fails open on errors: returns not-banned and reports via onError", async () => {
    const onError = vi.fn();
    vi.stubGlobal(
      "fetch",
      mockFetch(401, { error: { code: "unauthorized", message: "Invalid API key." } }),
    );
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test", onError });
    expect(await c.isBanned("u-1")).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]![0]).toBeInstanceOf(CautioError);
    expect(onError.mock.calls[0]![0].status).toBe(401);
  });

  it("fails closed when failClosed is set", async () => {
    vi.stubGlobal("fetch", mockFetch(500, {}));
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test", failClosed: true });
    expect(await c.isBanned("u-1")).toBe(true);
    const s = await c.users.getStatus("u-1");
    expect(s.status).toBe("banned");
    expect(s.known).toBe(false);
  });

  it("times out status checks at statusTimeoutMs and fails open", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const e = new Error("aborted");
            e.name = "AbortError";
            reject(e);
          });
        }),
      ),
    );
    const onError = vi.fn();
    const c = new Cautio({
      apiKey: KEY,
      baseUrl: "http://x.test",
      statusTimeoutMs: 20,
      onError,
    });
    expect(await c.isBanned("u-1")).toBe(false);
    expect(onError.mock.calls[0]![0]).toMatchObject({ code: "timeout" });
  });

  it("users.sync posts external_id/email and returns the status", async () => {
    const f = mockFetch(200, BANNED);
    vi.stubGlobal("fetch", f);
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test" });
    const s = await c.users.sync({ externalId: "u-1", email: "u@x.test" });
    expect(s.status).toBe("banned");
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("http://x.test/v1/users/sync");
    expect((init as RequestInit).method).toBe("POST");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      external_id: "u-1",
      email: "u@x.test",
    });
  });

  it("users.sync throws on API errors (no fail-open)", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch(400, { error: { code: "bad_request", message: "Invalid user payload." } }),
    );
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test" });
    await expect(c.users.sync({ externalId: "" })).rejects.toThrow(CautioError);
    await expect(
      c.users.sync({ externalId: "u-1", email: "x".repeat(321) }),
    ).rejects.toThrow(CautioError);
  });
});

describe("verifyWebhookSignature", () => {
  it("verifies a correctly signed payload and rejects tampering", async () => {
    const { verifyWebhookSignature } = await import("../src/index");
    const { createHash, createHmac } = await import("node:crypto");
    const secret = "whsec_test";
    const body = JSON.stringify({ type: "alert.created", data: { alert_id: "a1" } });
    const ts = Math.floor(Date.now() / 1000);
    const canonical = `POST\n/webhook\n${ts}\n${createHash("sha256").update(body).digest("hex")}`;
    const sig = createHmac("sha256", secret).update(canonical).digest("hex");
    expect(
      verifyWebhookSignature({ secret, timestamp: ts, signature: sig, rawBody: body }),
    ).toBe(true);
    expect(
      verifyWebhookSignature({ secret, timestamp: ts, signature: sig, rawBody: body + "x" }),
    ).toBe(false);
    expect(
      verifyWebhookSignature({ secret, timestamp: ts - 400, signature: sig, rawBody: body }),
    ).toBe(false);
  });
});
