-- Deleting an analysed repository. Only an admin of the owning organization
-- may delete its project, read off the token's `o.rol` claim (Clerk session
-- token v2). The project's analysis, files, edges, routes, gaps, roles and
-- insights go with it through the foreign keys' on delete cascade.

grant delete on public.projects to authenticated;

create policy "admins delete organization projects"
on public.projects for delete to authenticated
using (
  org_id = (select auth.jwt()) -> 'o' ->> 'id'
  and (select auth.jwt()) -> 'o' ->> 'rol' = 'admin'
);
