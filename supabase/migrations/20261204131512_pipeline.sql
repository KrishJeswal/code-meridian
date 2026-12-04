-- Phase 7: analyses are created by users and filled by a run.
--
-- The user creates the project and the analysis (policies below decide
-- where). The run that fetches, parses and stores outlives the request and
-- the 60-second Clerk token, so it writes with the secret key, and only
-- under the analysis id the user's own insert produced.

-- The seed's projects and analyses were placeholders with no files behind
-- them. Two analyses per project also break the one-per-repository rule
-- added below. The organization rows stay.
delete from public.projects
where id in (
  'a0000000-0000-4000-8000-000000000001',
  'a0000000-0000-4000-8000-000000000002',
  'a0000000-0000-4000-8000-000000000003',
  'a0000000-0000-4000-8000-000000000004'
);

create type public.analysis_stage as enum ('fetching', 'selecting', 'parsing', 'storing');

alter table public.analyses
  add column stage public.analysis_stage,
  add column stage_message text,
  -- When the stage last moved. A run with no movement for a few minutes is
  -- shown as stale: nothing here has a timeout that would fail it.
  add column stage_at timestamptz,
  add column adapter text,
  -- Every import statement seen. Resolved and unresolved ones are rows in
  -- edges; external and excluded ones are only counted.
  add column imports_total integer check (imports_total >= 0),
  -- One analysis per repository. Running it again replaces it in place.
  add constraint analyses_one_per_project unique (project_id),
  add constraint analyses_running_has_stage check (status <> 'running' or stage is not null);

alter table public.files
  add column module text not null default '.',
  add column lines integer check (lines >= 0),
  add column sha256 text,
  add column skip_detail text,
  -- Loaded by the framework by convention, so an empty import list says
  -- nothing about whether the file is used.
  add column reached_by_framework boolean not null default false;
alter table public.files alter column module drop default;

-- A dynamic import of a computed expression has no literal specifier; the
-- expression goes in detail instead.
alter table public.edges
  alter column specifier drop not null,
  add column line integer check (line > 0),
  add column detail text;

-- Users write exactly two things: a project, and an analysis of it. Both
-- only into the organization on their token, and the analysis only as
-- themselves and only as queued. Column grants keep everything else
-- (status, counts, errors) the run's to write.
grant insert (org_id, repo_owner, repo_name) on public.projects to authenticated;
grant insert (org_id, project_id, created_by) on public.analyses to authenticated;

create policy "members add organization projects"
on public.projects for insert to authenticated
with check (org_id = (select auth.jwt()) -> 'o' ->> 'id');

create policy "members start organization analyses"
on public.analyses for insert to authenticated
with check (
  org_id = (select auth.jwt()) -> 'o' ->> 'id'
  and created_by = (select auth.jwt()) ->> 'sub'
  and status = 'queued'
);

-- Re-running is the only update a user makes: back to queued, clean.
grant update (status, error, stage, stage_message, stage_at, started_at, finished_at) on public.analyses to authenticated;

create policy "members re-run organization analyses"
on public.analyses for update to authenticated
using (org_id = (select auth.jwt()) -> 'o' ->> 'id')
with check (
  org_id = (select auth.jwt()) -> 'o' ->> 'id'
  and status = 'queued'
  and error is null
  and stage is null
);

-- Live progress. The trigger publishes only the status, stage and message,
-- on a private channel per analysis, so the page has nothing to filter.
-- It sits on our own table, never on the realtime machinery.
create function public.publish_analysis_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('status', new.status, 'stage', new.stage, 'message', new.stage_message),
    'stage',
    'analysis:' || new.id::text,
    true
  );
  return null;
end;
$$;

revoke execute on function public.publish_analysis_stage() from public, anon, authenticated;

create trigger publish_analysis_stage
after update of status, stage, stage_message on public.analyses
for each row
when (
  old.status is distinct from new.status
  or old.stage is distinct from new.stage
  or old.stage_message is distinct from new.stage_message
)
execute function public.publish_analysis_stage();

-- The per-analysis channel pattern, analysis:<id>. A private channel is
-- joinable only through a policy on realtime.messages; without this one,
-- every subscription is refused and the progress page never updates.
-- Membership is decided by the analyses policy itself: the subquery only
-- sees the subscriber's organization's rows.
create policy "members receive their analyses' stages"
on realtime.messages for select to authenticated
using (
  realtime.messages.extension = 'broadcast'
  and realtime.topic() like 'analysis:%'
  and exists (
    select 1 from public.analyses a
    where a.id::text = substr(realtime.topic(), length('analysis:') + 1)
  )
);
