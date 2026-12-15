-- Allow the inline post-ingest processor to claim only one project's pending
-- events. p_project_id null preserves the original sweep behavior.
create or replace function public.claim_security_events(
  p_limit int,
  p_project_id uuid default null
)
returns setof public.security_events
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with claimed as (
    select e.id
    from public.security_events e
    where (e.status = 'pending'
           or (e.status = 'processing'
               and e.claimed_at < now() - interval '5 minutes'))
      and (p_project_id is null or e.project_id = p_project_id)
    order by e.occurred_at
    limit greatest(1, least(coalesce(p_limit, 50), 500))
    for update skip locked
  )
  update public.security_events e
  set status = 'processing',
      claimed_at = now(),
      attempts = e.attempts + 1
  from claimed
  where e.id = claimed.id
  returning e.*;
end;
$$;

drop function if exists public.claim_security_events(int);

alter function public.claim_security_events(int, uuid) owner to postgres;
revoke all on function public.claim_security_events(int, uuid)
  from public, anon, authenticated;
grant execute on function public.claim_security_events(int, uuid)
  to service_role;
