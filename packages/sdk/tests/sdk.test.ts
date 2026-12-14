import { describe, expect, it, vi, afterEach } from "vitest";
import { Cautio, CautioError } from "../src/index";

const KEY = `cau_${"a".repeat(43)}`;

function mockFetch(status: number, body: unknown = {}) {
  return vi.fn(async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("Cautio SDK", () => {
  it("rejects invalid api keys and inputs", () => {
    expect(() => new Cautio({ apiKey: "nope" })).toThrow(CautioError);
    const c = new Cautio({ apiKey: KEY });
    expect(() =>
      c.ingest({ type: "", severity: "info" } as never),
    ).rejects.toThrow();
    expect(() =>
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

  it("reports deduplicated responses", async () => {
    vi.stubGlobal("fetch", mockFetch(202, { event_id: null, deduplicated: true }));
    const c = new Cautio({ apiKey: KEY, baseUrl: "http://x.test" });
    const r = await c.ingest({ type: "t", severity: "info" });
    expect(r).toEqual({ eventId: null, deduplicated: true });
  });
});
