-- Phase 10: explanations, model-assigned roles, staleness.

-- A run labels files no convention identified after storing them.
alter type public.analysis_stage add value 'classifying' after 'storing';

alter table public.analyses
  -- The branch whose head was analysed, so staleness can ask what's on it now.
  add column branch text,
  -- What the classify stage did: how many it labelled and why any weren't
  -- ("unsure", over the cap, or the call failing). Never blank once run.
  add column classify_note text;

-- The explanation cache is written by the signed-in user who asked, into
-- their own organization, and never updated: a new input is a new key.
grant insert (org_id, input_hash, model, body) on public.explanations to authenticated;

create policy "members cache organization explanations"
on public.explanations for insert to authenticated
with check (org_id = (select auth.jwt()) -> 'o' ->> 'id');
