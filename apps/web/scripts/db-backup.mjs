// Backup helper: dumps the linked Supabase database (schema + data) to a
// timestamped SQL file under ./backups (gitignored — contains real data).
// Usage: node scripts/db-backup.mjs
// Requires: supabase CLI linked to the target project, DB password available
// (SUPABASE_DB_PASSWORD env or the CLI's stored credentials).
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outDir = path.join(repoRoot, "backups");
mkdirSync(outDir, { recursive: true });

const stamp = new Date().toISOString().slice(0, 10);
const file = path.join(outDir, `cautio-${stamp}.sql`);
const BIN = process.platform === "win32" ? "supabase.cmd" : "supabase";

console.log(`dumping linked database -> ${file}`);
execFileSync(BIN, ["db", "dump", "--linked", "-f", file], {
  cwd: repoRoot,
  stdio: "inherit",
  shell: process.platform === "win32",
});
console.log("done. Store this file somewhere outside Supabase.");
