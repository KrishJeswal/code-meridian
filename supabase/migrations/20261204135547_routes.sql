-- Phase 8: routes read from syntax, and the declarations that couldn't be.
-- Routes are exact or absent: a declaration whose method or full path the
-- syntax doesn't settle is a route_gaps row with a reason, never a route.

alter table public.routes
  add column line integer not null check (line > 0),
  add constraint routes_method_known check (method in ('GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'ALL')),
  add constraint routes_path_absolute check (path like '/%');

create table public.route_gaps (
  id bigint generated always as identity primary key,
  org_id text not null references public.organizations (id) on delete cascade,
  analysis_id uuid not null,
  file_id uuid not null,
  line integer not null check (line > 0),
  reason text not null,
  detail text not null,
  foreign key (analysis_id, org_id) references public.analyses (id, org_id) on delete cascade,
  foreign key (file_id, analysis_id) references public.files (id, analysis_id) on delete cascade
);

create index on public.route_gaps (analysis_id, org_id);
create index on public.route_gaps (file_id, analysis_id);
create index on public.route_gaps (org_id);

alter table public.route_gaps enable row level security;
revoke all on public.route_gaps from anon, authenticated;
grant select on public.route_gaps to authenticated;

create policy "members read organization rows"
on public.route_gaps for select to authenticated
using (org_id = (select auth.jwt()) -> 'o' ->> 'id');
