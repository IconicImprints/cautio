// Backup retention for encrypted dump files.
// Files are named <tier>-<stamp>.dump.age (current) or .dump.enc (legacy).
// Policy: daily kept 30 days, weekly newest 12, monthly newest 12.
// The single newest backup is never deleted.
// Usage: node backup-retention.mjs <dir> [--dry-run]
import { readdirSync, unlinkSync } from "node:fs";
import path from "node:path";

const DAILY_DAYS = 30;
const WEEKLY_KEEP = 12;
const MONTHLY_KEEP = 12;

function dateOf(name) {
  const d = name.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (d) return Date.UTC(+d[1], +d[2] - 1, +d[3]);
  const w = name.match(/(\d{4})-W(\d{2})/);
  if (w) return Date.UTC(+w[1], 0, 1) + (+w[2] - 1) * 7 * 864e5;
  const mo = name.match(/(\d{4})-(\d{2})\.dump\.(enc|age)$/);
  if (mo) return Date.UTC(+mo[1], +mo[2] - 1, 1);
  return 0;
}

export function planRetention(files, now = Date.now()) {
  const parsed = files
    .map((name) => {
      const m = name.match(/^(daily|weekly|monthly)-/);
      return m && /\.dump\.(enc|age)$/.test(name) ? { name, tier: m[1] } : null;
    })
    .filter(Boolean);

  const byTier = { daily: [], weekly: [], monthly: [] };
  for (const f of parsed) byTier[f.tier].push(f);
  for (const t of Object.values(byTier)) t.sort((a, b) => dateOf(b.name) - dateOf(a.name));

  const del = new Set();
  const dailyCutoff = now - DAILY_DAYS * 864e5;
  for (const f of byTier.daily) if (dateOf(f.name) < dailyCutoff) del.add(f.name);
  for (const f of byTier.weekly.slice(WEEKLY_KEEP)) del.add(f.name);
  for (const f of byTier.monthly.slice(MONTHLY_KEEP)) del.add(f.name);

  const newest = parsed.reduce((a, b) => (dateOf(b.name) > dateOf(a?.name ?? "") ? b : a), null);
  if (newest) del.delete(newest.name);

  return { delete: [...del], keep: parsed.map((p) => p.name).filter((n) => !del.has(n)) };
}

if (process.argv[1] && process.argv[1].endsWith("backup-retention.mjs")) {
  const dir = process.argv[2];
  const dry = process.argv.includes("--dry-run");
  if (!dir) { console.error("usage: backup-retention.mjs <dir> [--dry-run]"); process.exit(2); }
  const files = readdirSync(dir).filter((f) => /\.dump\.(enc|age)$/.test(f));
  const { delete: del, keep } = planRetention(files);
  for (const f of del) {
    if (!dry) unlinkSync(path.join(dir, f));
    console.log(`${dry ? "would delete" : "deleted"} ${f}`);
  }
  console.log(`retention: ${keep.length} kept, ${del.length} ${dry ? "to delete" : "deleted"}`);
}
