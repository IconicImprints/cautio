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
