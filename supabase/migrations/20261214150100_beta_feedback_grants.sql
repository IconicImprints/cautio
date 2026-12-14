grant select on public.beta_feedback to authenticated;
-- inserts go through submit_beta_feedback (security definer); no direct
-- insert grant needed. No anon access at all.
