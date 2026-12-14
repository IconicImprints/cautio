-- The webhook signing secret must never be readable via PostgREST after
-- creation/rotation. Replace the table-level SELECT grant with column-level
-- grants that exclude `secret`.
revoke select on public.webhooks from authenticated;
grant select (id, org_id, project_id, url, events, enabled, created_by, created_at, updated_at)
  on public.webhooks to authenticated;
