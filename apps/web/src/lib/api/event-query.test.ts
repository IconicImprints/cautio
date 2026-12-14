import { describe, expect, it } from "vitest";
import {
  EVENT_PAGE_SIZE,
  pageCount,
  parseEventQuery,
} from "./event-query";

describe("parseEventQuery", () => {
  it("defaults to page 1 with no filters", () => {
    const q = parseEventQuery({});
    expect(q).toEqual({
      page: 1,
      pageSize: EVENT_PAGE_SIZE,
      offset: 0,
    });
  });

  it("parses severity, type and page", () => {
    const q = parseEventQuery({
      severity: "critical",
      type: "auth.login_failed",
      page: "3",
    });
    expect(q.severity).toBe("critical");
    expect(q.type).toBe("auth.login_failed");
    expect(q.page).toBe(3);
    expect(q.offset).toBe(2 * EVENT_PAGE_SIZE);
  });

  it("rejects invalid severity and falls back to page 1", () => {
    expect(parseEventQuery({ severity: "fatal" }).severity).toBeUndefined();
    // whole parse fails -> defaults
    const q = parseEventQuery({ severity: "fatal", page: "2" });
    expect(q.page).toBe(1);
    expect(q.offset).toBe(0);
  });

  it("handles array values by taking the first", () => {
    const q = parseEventQuery({ severity: ["warning", "info"], page: ["2"] });
    expect(q.severity).toBe("warning");
    expect(q.page).toBe(2);
  });

  it("rejects out-of-range pages", () => {
    expect(parseEventQuery({ page: "0" }).page).toBe(1);
    expect(parseEventQuery({ page: "-2" }).page).toBe(1);
    expect(parseEventQuery({ page: "abc" }).page).toBe(1);
    expect(parseEventQuery({ page: "999999999" }).page).toBe(1);
  });

  it("trims type and rejects oversized", () => {
    expect(parseEventQuery({ type: "  x.y  " }).type).toBe("x.y");
    expect(parseEventQuery({ type: "t".repeat(121) }).type).toBeUndefined();
  });
});

describe("pageCount", () => {
  it("computes pages and floors at 1", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(1)).toBe(1);
    expect(pageCount(EVENT_PAGE_SIZE)).toBe(1);
    expect(pageCount(EVENT_PAGE_SIZE + 1)).toBe(2);
    expect(pageCount(45)).toBe(3);
  });
});
