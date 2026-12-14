-- Give update_webhook parameters defaults so PostgREST callers can omit them.
create or replace function public.update_webhook(
  p_webhook_id uuid,
  p_url text default null,
  p_events text[] default null,
  p_enabled boolean default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_hook public.webhooks%rowtype;
begin
  select * into v_hook from public.webhooks where id = p_webhook_id;
  if not found or not public.is_org_member(v_hook.org_id) then
    raise exception 'webhook_not_found' using errcode = 'P0002';
  end if;
  if p_url is not null and not public.webhook_input_valid(p_url, p_events) then
    raise exception 'invalid_webhook' using errcode = '22023';
  end if;
  update public.webhooks set
    url = coalesce(p_url, url),
    events = coalesce(p_events, events),
    enabled = coalesce(p_enabled, enabled),
    updated_at = now()
  where id = p_webhook_id;
end $$;
