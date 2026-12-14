-- Batch event completion: one RPC per claimed batch instead of one per
-- event. p_results is a jsonb array of {"id": uuid, "status":
-- "processed"|"failed", "error": text?}. Same semantics as
-- complete_event_processing: failed -> dead at 5 attempts.
create or replace function public.complete_events_batch(p_results jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_id uuid;
  v_status text;
  v_error text;
  v_attempts int;
  v_count int := 0;
begin
  if p_results is null or jsonb_typeof(p_results) <> 'array' then
    raise exception 'invalid_results' using errcode = '22023';
  end if;
  if jsonb_array_length(p_results) > 1000 then
    raise exception 'batch_too_large' using errcode = '22023';
  end if;

  for v_row in select * from jsonb_array_elements(p_results) loop
    v_id := (v_row->>'id')::uuid;
    v_status := v_row->>'status';
    v_error := left(coalesce(v_row->>'error', ''), 500);
    if v_status not in ('processed', 'failed') then
      raise exception 'invalid_status' using errcode = '22023';
    end if;

    update public.security_events
    set status = case
          when v_status = 'failed' and attempts + 1 >= 5 then 'dead'
          else v_status
        end,
        attempts = attempts + 1,
        last_error = case when v_status = 'failed' then nullif(v_error, '') else last_error end,
        processed_at = case when v_status = 'processed' then now() else processed_at end
    where id = v_id
      and status in ('processing', 'pending');
    if found then v_count := v_count + 1; end if;
  end loop;
  return v_count;
end $$;

revoke all on function public.complete_events_batch(jsonb) from public, anon, authenticated;
grant execute on function public.complete_events_batch(jsonb) to service_role;
