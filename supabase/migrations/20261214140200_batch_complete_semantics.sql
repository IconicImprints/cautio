-- Match complete_event_processing semantics exactly: attempts are
-- incremented at CLAIM time (not here); dead at attempts>=5; always set
-- processed_at + clear claimed_at; last_error overwritten each call.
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
    v_error := nullif(left(coalesce(v_row->>'error', ''), 500), '');
    if v_status not in ('processed', 'failed') then
      raise exception 'invalid_status' using errcode = '22023';
    end if;

    select attempts into v_attempts
    from public.security_events where id = v_id;
    if not found then continue; end if;

    update public.security_events
    set status = case
          when v_status = 'failed' and v_attempts >= 5 then 'dead'
          else v_status
        end,
        last_error = v_error,
        processed_at = now(),
        claimed_at = null
    where id = v_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;
