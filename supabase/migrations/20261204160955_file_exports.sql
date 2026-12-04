-- Phase 9: the names each file exports, ES module and CommonJS alike, read
-- from syntax. exports_incomplete says why the list may be missing names
-- (export *, a spread, a computed key). Both are null for a file that wasn't
-- parsed, and for every file of an analysis stored before this phase, until
-- it's re-run.

alter table public.files
  add column exports text[],
  add column exports_incomplete text,
  add constraint files_exports_only_parsed check (exports is null or parsed),
  add constraint files_exports_incomplete_read check (exports_incomplete is null or exports is not null);
