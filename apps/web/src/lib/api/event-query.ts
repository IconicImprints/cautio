import { z } from "zod";

// Pure parsing/validation for the events dashboard query string.
// Kept free of server-only imports so it is unit-testable.

export const EVENT_SEVERITIES = ["info", "warning", "critical"] as const;
export const EVENT_PAGE_SIZE = 20;
export const EVENT_MAX_PAGE = 10_000;

export const eventQuerySchema = z.object({
  severity: z.enum(EVENT_SEVERITIES).optional(),
  type: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).max(EVENT_MAX_PAGE).default(1),
});

export type EventQuery = z.infer<typeof eventQuerySchema>;

export interface ParsedEventQuery {
  severity?: (typeof EVENT_SEVERITIES)[number];
  type?: string;
  page: number;
  pageSize: number;
  /** 0-based offset for the query. */
  offset: number;
}

export function parseEventQuery(
  raw: Record<string, string | string[] | undefined>,
): ParsedEventQuery {
  const first = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;
  const parsed = eventQuerySchema.safeParse({
    severity: first(raw.severity) || undefined,
    type: first(raw.type) || undefined,
    page: first(raw.page) ?? 1,
  });
  if (!parsed.success) {
    return { page: 1, pageSize: EVENT_PAGE_SIZE, offset: 0 };
  }
  const q = parsed.data;
  return {
    severity: q.severity,
    type: q.type,
    page: q.page,
    pageSize: EVENT_PAGE_SIZE,
    offset: (q.page - 1) * EVENT_PAGE_SIZE,
  };
}

export function pageCount(total: number, pageSize = EVENT_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
