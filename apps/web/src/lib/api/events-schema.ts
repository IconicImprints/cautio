import { z } from "zod";

// Request body for POST /v1/events. Mirrors the checks inside
// public.ingest_event; the RPC remains the authoritative validator.
export const ingestEventSchema = z.object({
  type: z.string().trim().min(1).max(120),
  severity: z.enum(["info", "warning", "critical"]),
  payload: z.record(z.string(), z.unknown()).default({}),
  source: z.record(z.string(), z.unknown()).default({}),
  dedupe_key: z.string().trim().min(1).max(200).optional(),
  occurred_at: z.iso.datetime({ offset: true }).optional(),
});

export type IngestEventInput = z.infer<typeof ingestEventSchema>;
