-- api_keys.secret_hash must never be readable via PostgREST. Replace the
-- table-level SELECT grant with column-level grants that exclude it
-- (same pattern already used for webhooks.secret).
revoke select on public.api_keys from authenticated;
grant select (
  id, org_id, project_id, name, prefix, scopes,
  created_by, created_at, expires_at, revoked_at, last_used_at
) on public.api_keys to authenticated;
