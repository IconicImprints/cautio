-- beta_feedback select policy leaked rows whose org_id was NULL to every
-- authenticated user. org_id becomes NULL via ON DELETE SET NULL when an
-- org is deleted (account purge, project/org cleanup), so deleted-org
-- feedback turned world-readable. Restrict: authors always read their own
-- rows; org members read rows still attached to their org; NULL-org rows
-- are visible only to their author.
drop policy beta_feedback_select on public.beta_feedback;
create policy beta_feedback_select on public.beta_feedback
  for select to authenticated
  using (
    user_id = auth.uid()
    or (org_id is not null and public.is_org_member(org_id))
  );
