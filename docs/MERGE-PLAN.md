# Merge plan — PRs #8 → #13

All six PRs are open, unmerged, and reported MERGEABLE/CLEAN by GitHub.
The branch chain is linear, so merges must happen **in order**; after each
merge, retarget the next PR to `main` (GitHub does this automatically when
the base branch is deleted, but verify the base before merging).

## Order

| # | PR | Branch | Base | Contains |
|---|-----|--------|------|----------|
| 1 | #8  | `phase-3-auth`               | `main`                  | Auth, orgs/projects, RLS foundation |
| 2 | #9  | `phase-4-core-schema`        | `phase-3-auth`          | Events, API keys, alerts schema + ingest API |
| 3 | #10 | `phase-5-dashboard`          | `phase-4-core-schema`   | Dashboard UI: keys, events, rules, alerts |
| 4 | #11 | `phase-5b-detection-engine`  | `phase-5-dashboard`     | Detection evaluator, worker, rate limiting, SDK |
| 5 | #12 | `phase-6-production-readiness` | `phase-5b-detection-engine` | Cron worker, webhooks, signing, retention, notifications UI |
| 6 | #13 | `phase-7-beta-readiness`     | `phase-6-production-readiness` | Security fixes, load tests, status page, per-user prefs |
| 7 | #14 | `phase-8-beta-launch`        | `phase-7-beta-readiness`       | Worker throughput, onboarding checklist, feedback, example app |
| 8 | #15 | `phase-9-private-beta-readiness` | `phase-8-beta-launch`      | Delivery CAS claims, DX fixes, backup docs, beta sim |

Dependabot PRs #3–#7 target `main` independently — they can merge before or
after the phase chain, but rebase/retarget them after #8 lands since they
touch shared files (`package.json`, lockfile, workflows).

## Before each merge

1. Confirm CI `check` is green on the PR head.
2. Merge with a **merge commit** (not squash). This is the recommended
   strategy and resolves the squash-merge rule in `docs/PROJECT.md`:
   every phase branch contains its ancestors' commits, so merge commits
   keep each retargeted PR's diff limited to its own changes. Squash
   merges would rewrite those commits on `main`, forcing a rebase of
   every remaining phase branch after each merge and likely producing
   conflicts. Adopting merge commits here requires explicit approval to
   amend the PROJECT.md rule; otherwise squash + rebase each branch.
3. After merging #N, edit PR #N+1's base to `main` if GitHub hasn't already,
   and confirm it still shows MERGEABLE/CLEAN.

## Follow-up fix branches (phase-11 audit)

Three small branches are based on the `phase-9-private-beta-readiness`
tip and should merge after #15 (or be folded into the stack earlier):

| Branch | Contents |
|--------|----------|
| `fix/html-hydration-warning` | `suppressHydrationWarning` + `data-scroll-behavior` on `<html>` |
| `fix/restore-email-verification-guard` | migration restoring `create_project` email guard (repairs dev-DB drift from remote-only migration `20261214170000`, marked `reverted`) |
| `fix/e2e-auth-status-card` | updates stale e2e assertion for the phase-8 checklist UI |

## Migration ordering

Migrations are timestamp-ordered and were applied sequentially to the dev
project via `supabase db push`; `supabase db lint --linked` is clean.
Applied migrations must never be edited — all fixes shipped as new
migrations. On merge to `main`, run `supabase db push` against production
**once, after all PRs are merged** (or per-PR if you deploy continuously —
migrations are additive and safe in order).

## Conflicts

GitHub reports all PRs MERGEABLE/CLEAN. The only files touched by multiple
branches are expected integration points (`.env.example`, `docs/`,
`sdk/package.json`); no manual conflict resolution is anticipated, but
re-check after each merge since later branches were cut before earlier ones
landed.

## Post-merge verification

1. `supabase db push` (production) — confirm all migrations apply cleanly.
2. `npm install && npm run build` from `main`.
3. Regenerate `apps/web/src/lib/supabase/database.types.ts`
   (`supabase gen types typescript --linked`) and commit if it drifted.
4. Run `npm run test`, `npm run test:rls`, SDK tests.
5. Verify `/status` renders and `/api/internal/worker` returns 401 without
   `CRON_SECRET`.
