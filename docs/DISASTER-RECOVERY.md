# Cautio — Disaster Recovery

How to recover the Cautio database if the primary Supabase project is lost,
corrupted, or inaccessible.

## What exists

- **Daily encrypted backups** via `.github/workflows/db-backup.yml` (02:00 UTC).
- Storage: orphan branch `backup-store` in this repo — files
  `store/<tier>-<date>.dump.enc`, AES-256-CBC encrypted (PBKDF2).
- Retention: daily 30 days, weekly (Sundays) 12, monthly (1st) 12.
- Verification: every backup is decrypted and its archive TOC listed before
  publishing; `store/backup-status.json` records the last success.
- Weekly **restore drill** (`db-restore-drill.yml`) proves a backup actually
  restores into a disposable Postgres — run log is the evidence.
- Migration replay: `supabase/migrations/` (22 files, additive, forward-only)
  rebuilds schema on any Postgres 17.

## Retrieve a backup

```bash
git clone --depth 1 --branch backup-store \
  https://github.com/IconicImprints/cautio.git cautio-backups
ls cautio-backups/store/            # pick newest daily-*.dump.enc
```

Requires repo access (branch is private). The encryption key is **not** in
the repo — get it from the team password manager / GitHub secret
`BACKUP_ENCRYPTION_KEY` (Settings → Secrets → Actions; visible to admins).

## Decrypt

```bash
openssl enc -d -aes-256-cbc -pbkdf2 \
  -in daily-YYYY-MM-DD.dump.enc -out cautio.dump \
  -pass pass:'<BACKUP_ENCRYPTION_KEY>'
file cautio.dump   # expect: PostgreSQL custom database dump
```

## Restore into a separate Supabase project

Never restore over production. Always a fresh project:

1. Supabase dashboard → New project (any region; note the ref).
2. `supabase link --project-ref <new-ref>` in this repo.
3. `supabase db push` — applies all migrations (schema).
4. Restore data:

   ```bash
   # via pooler/direct connection string of the NEW project
   pg_restore "$NEW_DB_URL" --no-owner --no-privileges cautio.dump
   # or plain SQL if you converted: psql "$NEW_DB_URL" -f cautio.sql
   ```

   Note: `pg_dump --format=custom` output restores with `pg_restore`, not
   `psql`.

5. Recreate roles the dump references? We dump with `--no-owner
   --no-privileges`, so objects land owned by the connecting role — then
   re-apply grants via a follow-up migration if needed (current schema
   grants are recreated by migrations).
6. Update Vercel env vars to the new project:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`; update `SUPABASE_DB_URL` secret if the
   backup role is recreated.
7. Redeploy (`vercel redeploy` or push to main).

## Verify the restore

```sql
select count(*) from public.projects;
select count(*) from public.security_events;
select count(*) from auth.users;
select * from supabase_migrations.schema_migrations order by version desc limit 5;
```

Compare row counts with `store/backup-status.json` era expectations and the
restore-drill workflow logs. Then smoke-test: `/status`, sign in, dashboard.

## If the primary DB is unavailable right now

- The app degrades honestly: ingest returns 500, dashboard errors, worker
  records `worker_runs.error` — no data is fabricated.
- Events sent during the outage are lost (ingest is synchronous). For beta
  scale this is acceptable; for production, queue client-side or accept the
  gap — document the outage window.
- Restore into a new project per above; total recovery time is dominated by
  Supabase project provisioning (~2 min) + `db push` (~1 min) +
  `pg_restore` (seconds at current size).

## Key management

- `BACKUP_ENCRYPTION_KEY`: GitHub Actions secret + password manager copy.
  Rotate by: generate new key → update secret → next backup uses it (old
  backups need the OLD key — keep old keys until all backups under them
  expire, i.e. ~12 months, or re-encrypt).
- `SUPABASE_DB_URL`: contains the `cautio_backup` role password (read-only,
  `pg_read_all_data`). Rotate via SQL `alter role cautio_backup password` +
  update the secret.
- Both are write-only in GitHub; never commit them.
