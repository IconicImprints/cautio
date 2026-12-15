// Scheduled worker entry point for Vercel Cron (see vercel.json crons).
// Vercel sends `Authorization: Bearer $CRON_SECRET` automatically when the
// CRON_SECRET env var is set. No other auth is accepted; the route is never
// publicly useful without the secret. Runs the same core as
// scripts/process-events.ts.
import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { runWorker } from "@/lib/worker/run";

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json({ error: "worker_not_configured" }, { status: 503 });
  }
  const stats = await runWorker({
    supabaseUrl: url,
    serviceKey,
    batchSize: 100,
    maxBatches: 10,
    timeBudgetMs: 50_000,
    // Destructive retention purges stay opt-in via env; default off.
    retentionApply: process.env.CAUTIO_RETENTION_APPLY === "true",
  });
  return NextResponse.json(stats, { status: stats.error ? 500 : 200 });
}
