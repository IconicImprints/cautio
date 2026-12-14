import { describe, expect, it } from "vitest";
import {
  evaluateRule,
  extractField,
  parseRuleConfig,
  type DetectionRuleLike,
  type SecurityEventLike,
} from "./evaluate";

const event: SecurityEventLike = {
  id: "e1",
  project_id: "p1",
  type: "auth.login_failed",
  severity: "warning",
  occurred_at: "2026-01-01T00:00:00Z",
  source: { ip: "1.2.3.4" },
  payload: { user_id: "u1" },
};

const rule = (over: Partial<DetectionRuleLike> = {}): DetectionRuleLike => ({
  id: "r1",
  project_id: "p1",
  name: "Repeated failures",
  type: "event_threshold",
  config: { event_type: "auth.login_failed", window_minutes: 15, threshold: 5 },
  enabled: true,
  ...over,
});

describe("parseRuleConfig", () => {
  it("parses event_threshold with defaults and clamps", () => {
    const c = parseRuleConfig("event_threshold", { threshold: 99999 });
    expect(c.ok && c.threshold).toBe(10000);
    const d = parseRuleConfig("event_threshold", {});
    expect(d.ok && d.windowMinutes).toBe(15);
    expect(d.ok && d.severity).toBe("warning");
  });

  it("rejects bad field paths and unknown types", () => {
    expect(parseRuleConfig("distinct_field_threshold", { field: "bad path!" }).ok).toBe(false);
    expect(parseRuleConfig("distinct_field_threshold", {}).ok).toBe(false);
    expect(parseRuleConfig("eval(user)", {}).ok).toBe(false);
    expect(parseRuleConfig("event_threshold", { severity: "bogus" }).ok).toBe(true);
  });
});

describe("evaluateRule", () => {
  it("matches when count reaches threshold", () => {
    const m = evaluateRule(rule(), event, { typeCount: 5, distinctCount: 0 });
    expect(m?.severity).toBe("warning");
    expect(m?.ruleId).toBe("r1");
  });

  it("does not match below threshold, wrong type, or disabled", () => {
    expect(evaluateRule(rule(), event, { typeCount: 4, distinctCount: 0 })).toBeNull();
    expect(
      evaluateRule(rule({ config: { event_type: "other" } }), event, {
        typeCount: 9,
        distinctCount: 0,
      }),
    ).toBeNull();
    expect(
      evaluateRule(rule({ enabled: false }), event, { typeCount: 9, distinctCount: 0 }),
    ).toBeNull();
  });

  it("distinct_field_threshold uses distinctCount", () => {
    const r = rule({
      type: "distinct_field_threshold",
      config: { event_type: "auth.login_failed", field: "source.ip", threshold: 3 },
    });
    expect(evaluateRule(r, event, { typeCount: 9, distinctCount: 3 })?.severity).toBe("warning");
    expect(evaluateRule(r, event, { typeCount: 9, distinctCount: 2 })).toBeNull();
  });

  it("extractField resolves source/payload paths", () => {
    expect(extractField(event, "source.ip")).toBe("1.2.3.4");
    expect(extractField(event, "payload.user_id")).toBe("u1");
    expect(extractField(event, "payload.missing.deep")).toBeNull();
    expect(extractField(event, "evil.exec")).toBeNull();
  });
});
