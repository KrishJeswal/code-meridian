import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { classify } from "@/lib/ai/classify";
import { MODEL } from "@/lib/ai/client";
import type { ClassifyItem } from "@/lib/ai/prompts";
import { reach } from "@/lib/map/reach";
import { FRAMEWORK_NAMES } from "@/lib/taxonomy";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import type { ParseResult } from "@/parser/contract";
import { ADAPTERS } from "@/parser/adapters";
import { parseSelection, selectFiles } from "@/parser/index";
import { invariantViolations } from "@/parser/read";
import { downloadArchive, locate } from "./github";
import type { RepoRef } from "./repo-url";

type Db = SupabaseClient<Database>;
type Stage = Database["public"]["Enums"]["analysis_stage"];
type Update = Database["public"]["Tables"]["analyses"]["Update"];

const BATCH = 1000;

class RunError extends Error {}

async function ok<T extends { error: { message: string } | null }>(what: string, q: PromiseLike<T>): Promise<T> {
  const r = await q;
  if (r.error) throw new RunError(`${what}: ${r.error.message}`);
  return r;
}

// Runs after the response that created or re-queued the analysis has been
// sent, inside the same server process. It writes with the secret key, and
// only under this analysis id, whose organization the user's own insert or
// update was checked against by policy.
export async function runAnalysis(analysisId: string, ref: RepoRef): Promise<void> {
  const db = createAdminSupabase();
  let stage: Stage = "fetching";
  const move = async (next: Stage, message: string, extra: Update = {}) => {
    stage = next;
    await ok(
      "Recording the stage",
      db
        .from("analyses")
        .update({ ...extra, stage: next, stage_message: message, stage_at: new Date().toISOString() })
        .eq("id", analysisId),
    );
  };

  let dir: string | null = null;
  try {
    const { data: row } = await ok(
      "Reading the analysis",
      db.from("analyses").select("org_id").eq("id", analysisId).single(),
    );
    if (!row) throw new RunError("The analysis row is gone");
    const orgId = row.org_id;
    const now = new Date().toISOString();
    await move("fetching", `Looking up ${ref.owner}/${ref.name} on GitHub`, {
      status: "running",
      started_at: now,
      finished_at: null,
      error: null,
    });
    // A re-run replaces the previous result. Files cascade to edges, roles
    // and insights.
    await ok("Clearing the previous result", db.from("files").delete().eq("analysis_id", analysisId));

    const { sha, branch } = await locate(ref);
    await move("fetching", `Downloading ${branch} at ${sha.slice(0, 7)}`, { commit_sha: sha, branch });
    dir = await mkdtemp(path.join(tmpdir(), "meridian-"));
    const bytes = await downloadArchive(ref, sha, dir);

    await move("selecting", `Selecting source files from a ${(bytes / 1024 / 1024).toFixed(1)} MB archive`);
    const selection = selectFiles(dir);
    const found = selection.walk.files.length;
    if (found === 0) throw new RunError("No TypeScript or JavaScript files were found in the repository.");

    // Written and awaited before parsing starts: the parse is synchronous
    // and holds the process until it finishes.
    await move("parsing", `Parsing ${found.toLocaleString("en-US")} source files`);
    const result = parseSelection(selection, { adapters: ADAPTERS });
    const violations = invariantViolations(result);
    if (violations.length > 0) throw new RunError(`The parse result is inconsistent: ${violations.slice(0, 3).join("; ")}`);

    await move(
      "storing",
      `Storing ${result.files.length.toLocaleString("en-US")} files, ${result.coverage.imports.total.toLocaleString("en-US")} imports and ${result.routes.length.toLocaleString("en-US")} routes`,
    );
    const ids = await store(db, analysisId, orgId, result);

    const unidentified = result.files.filter((f) => f.parsed && f.role === null);
    let classifyNote = "Every parsed file was identified by convention; nothing for the model to label.";
    if (unidentified.length > 0) {
      await move("classifying", `Labelling ${unidentified.length.toLocaleString("en-US")} files no convention identified`);
      classifyNote = await labelUnidentified(db, analysisId, orgId, result, unidentified, ids);
    }

    const c = result.coverage;
    await ok(
      "Recording completion",
      db
        .from("analyses")
        .update({
          status: "complete",
          stage: null,
          stage_message: null,
          stage_at: new Date().toISOString(),
          finished_at: new Date().toISOString(),
          adapter: result.adapter,
          files_total: c.files.found,
          files_parsed: c.files.parsed,
          files_skipped: c.files.skipped,
          imports_total: c.imports.total,
          classify_note: classifyNote,
        })
        .eq("id", analysisId),
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // The stage stays as it was, so the row says where it failed as well as
    // why. Partial rows from a failed store are removed.
    const failed = await db
      .from("analyses")
      .update({ status: "failed", error: message, stage, stage_message: message, finished_at: new Date().toISOString() })
      .eq("id", analysisId);
    if (failed.error) console.error(`analysis ${analysisId}: failed (${message}) and recording it also failed: ${failed.error.message}`);
    await db.from("files").delete().eq("analysis_id", analysisId);
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}

async function insertAll<T>(what: string, rows: T[], insert: (batch: T[]) => PromiseLike<{ error: { message: string } | null }>) {
  for (let i = 0; i < rows.length; i += BATCH) await ok(what, insert(rows.slice(i, i + BATCH)));
}

// Never fails the run: a model that's down or out of quota leaves files
// unidentified, and the note says why.
async function labelUnidentified(
  db: Db,
  analysisId: string,
  orgId: string,
  r: ParseResult,
  files: ParseResult["files"],
  ids: ReadonlyMap<string, string>,
): Promise<string> {
  const outs = new Map<string, string[]>();
  const ins = new Map<string, string[]>();
  for (const e of r.edges) {
    outs.set(e.source, [...(outs.get(e.source) ?? []), e.target]);
    ins.set(e.target, [...(ins.get(e.target) ?? []), e.source]);
  }
  const items: ClassifyItem[] = files.map((f) => ({
    path: f.path,
    sha256: f.sha256,
    exports: f.exports,
    imports: outs.get(f.path) ?? [],
    importedBy: ins.get(f.path) ?? [],
  }));
  const framework = r.adapter === "none" ? "TypeScript/JavaScript" : (FRAMEWORK_NAMES[r.adapter] ?? r.adapter);
  try {
    const { labels, note } = await classify(db, orgId, framework, items);
    const rows = [...labels].flatMap(([path, role]) => {
      const fileId = ids.get(path);
      return fileId ? [{ org_id: orgId, analysis_id: analysisId, file_id: fileId, role, source: "model" as const, model: MODEL }] : [];
    });
    await insertAll("Storing model roles", rows, (b) => db.from("file_roles").insert(b));
    return note;
  } catch (e) {
    return `Not labelled: ${e instanceof Error ? e.message : String(e)}`;
  }
}

async function store(db: Db, analysisId: string, orgId: string, r: ParseResult): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (let i = 0; i < r.files.length; i += BATCH) {
    const batch = r.files.slice(i, i + BATCH).map((f) => ({
      org_id: orgId,
      analysis_id: analysisId,
      path: f.path,
      module: f.module,
      size_bytes: f.sizeBytes,
      lines: f.lines,
      sha256: f.sha256,
      parsed: f.parsed,
      skip_reason: f.skipReason,
      skip_detail: f.skipDetail,
      reached_by_framework: f.reachedByFramework,
      exports: f.exports,
      exports_incomplete: f.exportsIncomplete,
    }));
    const { data } = await ok("Storing files", db.from("files").insert(batch).select("id, path"));
    for (const row of data ?? []) ids.set(row.path, row.id);
  }
  const id = (p: string): string => {
    const v = ids.get(p);
    if (v === undefined) throw new RunError(`Stored files are missing ${p}`);
    return v;
  };

  // External and excluded imports aren't rows: they have no file on either
  // end in this repository. They're counted in imports_total.
  const edges = r.imports
    .filter((i) => i.status === "resolved" || i.status === "unresolved")
    .map((i) => ({
      org_id: orgId,
      analysis_id: analysisId,
      source_file_id: id(i.source),
      target_file_id: i.target === null ? null : id(i.target),
      specifier: i.specifier,
      kind: i.kind,
      type_only: i.typeOnly,
      unresolved_reason: i.reason,
      line: i.line,
      detail: i.detail,
    }));
  await insertAll("Storing imports", edges, (b) => db.from("edges").insert(b));

  const roles = r.files.flatMap((f) =>
    f.role === null
      ? []
      : [{ org_id: orgId, analysis_id: analysisId, file_id: id(f.path), role: f.role, source: "convention" as const }],
  );
  await insertAll("Storing roles", roles, (b) => db.from("file_roles").insert(b));

  const routes = r.routes.map((x) => ({
    org_id: orgId,
    analysis_id: analysisId,
    file_id: id(x.file),
    method: x.method,
    path: x.path,
    line: x.line,
  }));
  await insertAll("Storing routes", routes, (b) => db.from("routes").insert(b));
  const gaps = r.routeGaps.map((g) => ({
    org_id: orgId,
    analysis_id: analysisId,
    file_id: id(g.file),
    line: g.line,
    reason: g.reason,
    detail: g.detail,
  }));
  await insertAll("Storing route gaps", gaps, (b) => db.from("route_gaps").insert(b));

  const insights = r.files.map((f) => ({
    org_id: orgId,
    analysis_id: analysisId,
    file_id: id(f.path),
    fan_in: f.fanIn,
    fan_out: f.fanOut,
    blast_radius: reach(r.edges, f.path, "dependents", 2).levels.flat().length,
  }));
  await insertAll("Storing fan counts", insights, (b) => db.from("insights").insert(b));
  return ids;
}
