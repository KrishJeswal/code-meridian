-- Phase 12: tokens scoped to one analysis.
--
-- The agent's tools read with a short-lived token (signed by a key imported
-- into this project's JWT signing keys) that carries the organization in
-- `o.id`, like a Clerk session, plus `analysis_id`. A token naming an
-- analysis sees that analysis's rows and nothing else in its organization,
-- and can write nothing. Tokens without the claim (every Clerk session) are
-- unaffected: the added clause is true when the claim is absent.

alter policy "members read organization rows" on public.analyses
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and ((select auth.jwt()) ->> 'analysis_id' is null or id = ((select auth.jwt()) ->> 'analysis_id')::uuid)
  );

-- The project of the named analysis only.
alter policy "members read organization rows" on public.projects
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and (
      (select auth.jwt()) ->> 'analysis_id' is null
      or exists (select 1 from public.analyses a where a.project_id = projects.id and a.id = ((select auth.jwt()) ->> 'analysis_id')::uuid)
    )
  );

alter policy "members read organization rows" on public.files
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and ((select auth.jwt()) ->> 'analysis_id' is null or analysis_id = ((select auth.jwt()) ->> 'analysis_id')::uuid)
  );

alter policy "members read organization rows" on public.edges
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and ((select auth.jwt()) ->> 'analysis_id' is null or analysis_id = ((select auth.jwt()) ->> 'analysis_id')::uuid)
  );

alter policy "members read organization rows" on public.routes
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and ((select auth.jwt()) ->> 'analysis_id' is null or analysis_id = ((select auth.jwt()) ->> 'analysis_id')::uuid)
  );

alter policy "members read organization rows" on public.route_gaps
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and ((select auth.jwt()) ->> 'analysis_id' is null or analysis_id = ((select auth.jwt()) ->> 'analysis_id')::uuid)
  );

alter policy "members read organization rows" on public.file_roles
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and ((select auth.jwt()) ->> 'analysis_id' is null or analysis_id = ((select auth.jwt()) ->> 'analysis_id')::uuid)
  );

alter policy "members read organization rows" on public.insights
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and ((select auth.jwt()) ->> 'analysis_id' is null or analysis_id = ((select auth.jwt()) ->> 'analysis_id')::uuid)
  );

-- The explanation cache belongs to no single analysis; a scoped token has
-- no reason to read it.
alter policy "members read organization rows" on public.explanations
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and (select auth.jwt()) ->> 'analysis_id' is null
  );

-- Scoped tokens write nothing.
alter policy "members add organization projects" on public.projects
  with check (org_id = (select auth.jwt()) -> 'o' ->> 'id' and (select auth.jwt()) ->> 'analysis_id' is null);

alter policy "members start organization analyses" on public.analyses
  with check (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and created_by = (select auth.jwt()) ->> 'sub'
    and status = 'queued'
    and (select auth.jwt()) ->> 'analysis_id' is null
  );

alter policy "members re-run organization analyses" on public.analyses
  using (org_id = (select auth.jwt()) -> 'o' ->> 'id' and (select auth.jwt()) ->> 'analysis_id' is null)
  with check (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and status = 'queued'
    and error is null
    and stage is null
    and (select auth.jwt()) ->> 'analysis_id' is null
  );

alter policy "admins delete organization projects" on public.projects
  using (
    org_id = (select auth.jwt()) -> 'o' ->> 'id'
    and (select auth.jwt()) -> 'o' ->> 'rol' = 'admin'
    and (select auth.jwt()) ->> 'analysis_id' is null
  );

alter policy "members cache organization explanations" on public.explanations
  with check (org_id = (select auth.jwt()) -> 'o' ->> 'id' and (select auth.jwt()) ->> 'analysis_id' is null);
