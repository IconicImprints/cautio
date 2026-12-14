-- Tighten webhook_input_valid: reject obvious internal targets at insert
-- time (delivery-time DNS/IP checks remain the hard enforcement).
create or replace function public.webhook_input_valid(p_url text, p_events text[])
returns boolean
language sql immutable set search_path = '' as $$
  select p_url ~ '^https?://'
     and char_length(p_url) <= 2048
     and (p_events is null or p_events <@ array['alert.created']::text[])
     -- no credentials in URL
     and p_url !~* '^https?://[^/@]+@'
     -- hostname must contain a dot (blocks localhost, single-label names)
     and substring(p_url from '^https?://([^/:?#]+)') ~ '\.'
     -- block loopback/private/link-local IP literals and internal TLDs
     and substring(p_url from '^https?://([^/:?#]+)') !~* '^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[01])\.|0\.|\[::1\]|.*\.(internal|local))';
$$;
