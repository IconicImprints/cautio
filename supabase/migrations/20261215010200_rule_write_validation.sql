-- Validate detection-rule config at write time. Previously any JSON object
-- was accepted; invalid configs were silently clamped or never fired.
-- Known types only, threshold 2..1000 (reject, never clamp),
-- window_minutes 1..1440, allowlisted config keys per type.

create or replace function public.detection_rule_config_valid(
  p_type text,
  p_config jsonb
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_keys text[];
  v_threshold numeric;
  v_window numeric;
  v_severity text;
  v_event_type text;
  v_field text;
begin
  if p_type not in ('event_threshold', 'distinct_field_threshold') then
    return false;
  end if;
  if jsonb_typeof(coalesce(p_config, '{}'::jsonb)) <> 'object' then
    return false;
  end if;

  -- Allowlisted keys only.
  select coalesce(array_agg(k order by k), '{}'::text[]) into v_keys
  from jsonb_object_keys(coalesce(p_config, '{}'::jsonb)) as k;
  if p_type = 'event_threshold' then
    if exists (select 1 from unnest(v_keys) k
               where k not in ('event_type','window_minutes','threshold','severity')) then
      return false;
    end if;
  else
    if exists (select 1 from unnest(v_keys) k
               where k not in ('event_type','window_minutes','threshold','severity','field')) then
      return false;
    end if;
    v_field := p_config ->> 'field';
    if v_field is null
       or v_field !~ '^[a-zA-Z0-9_.]{1,120}$'
       or v_field !~ '^(source|payload)\.' then
      return false;
    end if;
  end if;

  if p_config ? 'threshold' then
    if jsonb_typeof(p_config -> 'threshold') <> 'number' then
      return false;
    end if;
    v_threshold := (p_config ->> 'threshold')::numeric;
    if v_threshold <> trunc(v_threshold) or v_threshold < 2 or v_threshold > 1000 then
      return false;
    end if;
  end if;

  if p_config ? 'window_minutes' then
    if jsonb_typeof(p_config -> 'window_minutes') <> 'number' then
      return false;
    end if;
    v_window := (p_config ->> 'window_minutes')::numeric;
    if v_window <> trunc(v_window) or v_window < 1 or v_window > 1440 then
      return false;
    end if;
  end if;

  if p_config ? 'severity' then
    if jsonb_typeof(p_config -> 'severity') <> 'string' then
      return false;
    end if;
    v_severity := p_config ->> 'severity';
    if v_severity not in ('info', 'warning', 'critical') then
      return false;
    end if;
  end if;

  if p_config ? 'event_type' then
    if jsonb_typeof(p_config -> 'event_type') <> 'string' then
      return false;
    end if;
    v_event_type := p_config ->> 'event_type';
    if v_event_type !~ '^[a-zA-Z0-9_.:-]{1,120}$' then
      return false;
    end if;
  end if;

  return true;
end;
$$;

revoke all on function public.detection_rule_config_valid(text, jsonb)
  from public, anon;
grant execute on function public.detection_rule_config_valid(text, jsonb)
  to authenticated;

-- Wire it into the shared input validator used by create/update.
create or replace function public.detection_rule_input_valid(
  p_name text,
  p_type text,
  p_config jsonb
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select char_length(btrim(coalesce(p_name, ''))) between 1 and 80
     and char_length(btrim(coalesce(p_type, ''))) between 1 and 120
     and char_length(coalesce(p_config::text, '')) <= 16384
     and jsonb_typeof(coalesce(p_config, '{}'::jsonb)) = 'object'
     and public.detection_rule_config_valid(btrim(p_type), p_config);
$$;

-- Disable existing rules that no longer pass write-time validation.
-- (Found in production: two rules using window_seconds/threshold>1000 and
-- one with an unknown rule type. They could never fire correctly.)
update public.detection_rules
set enabled = false, updated_at = now()
where not public.detection_rule_config_valid(type, config);
