"use server";

import { auth } from "@clerk/nextjs/server";
import { refresh } from "next/cache";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { flushTraces } from "@/lib/ai/client";
import { explainFile, explainFolder, type Explained } from "@/lib/ai/explain";
import { beginAnalysis } from "@/lib/analysis/begin";
import { runAnalysis } from "@/lib/pipeline/run";
import { isStale } from "@/lib/pipeline/stale";
import { createServerSupabase } from "@/lib/supabase/server";

export interface StartState {
  error: string | null;
}

// Everything here runs as the user: the policies decide which organization
// the project and analysis land in. Only the run itself, scheduled with
// after(), writes with the secret key.
export async function startAnalysis(_prev: StartState, form: FormData): Promise<StartState> {
  const r = await beginAnalysis(String(form.get("url") ?? ""));
  if ("error" in r) return r;
  redirect(`/analyses/${r.id}`);
}

// Re-running replaces the analysis in place. Allowed once it has finished,
// or when it has stopped moving; never on top of a run that is still going.
export async function rerunAnalysis(analysisId: string): Promise<void> {
  const supabase = await createServerSupabase();
  const { data: a, error } = await supabase
    .from("analyses")
    .select("status, stage_at, created_at, project:projects (repo_owner, repo_name)")
    .eq("id", analysisId)
    .maybeSingle();
  if (error) throw new Error(`Loading the analysis failed: ${error.message}`);
  if (!a || !a.project) redirect("/");
  const finished = a.status === "complete" || a.status === "failed";
  if (finished || isStale(a, Date.now())) {
    const reset = await supabase
      .from("analyses")
      // stage_at restarts the stale clock; without it the old created_at
      // would make the re-queued row look abandoned at once.
      .update({ status: "queued", error: null, stage: null, stage_message: null, stage_at: new Date().toISOString(), started_at: null, finished_at: null })
      .eq("id", analysisId)
      .select("id");
    if (reset.error) throw new Error(`Re-running failed: ${reset.error.message}`);
    if (reset.data.length === 1) {
      const ref = { owner: a.project.repo_owner, name: a.project.repo_name };
      after(() => runAnalysis(analysisId, ref));
    }
  }
  redirect(`/analyses/${analysisId}`);
}

export interface DeleteState {
  error: string | null;
}

// Removes the repository and, through the foreign keys, its analysis and
// everything stored for it. Whether this user may is the delete policy's
// call (org admins only); a run that is still moving is refused here, since
// it would go on writing to rows that no longer exist.
export async function deleteRepository(projectId: string): Promise<DeleteState> {
  const supabase = await createServerSupabase();
  const { data: a, error } = await supabase
    .from("analyses")
    .select("status, stage_at, created_at")
    .eq("project_id", projectId)
    .maybeSingle();
  if (error) return { error: `Loading the analysis failed: ${error.message}` };
  if (a && (a.status === "queued" || a.status === "running") && !isStale(a, Date.now()))
    return { error: "It's still being analysed. Delete it once the run finishes." };

  const removed = await supabase.from("projects").delete().eq("id", projectId).select("id");
  if (removed.error) return { error: `Deleting failed: ${removed.error.message}` };
  if (removed.data.length === 0) return { error: "Not deleted: only an admin of this organization can delete a repository." };
  // The dashboard is dynamic, not cached: rerunning its render is enough.
  refresh();
  return { error: null };
}

export type ExplainTarget = { kind: "file"; path: string } | { kind: "folder"; label: string; paths: string[] };
export type ExplainResult = ({ ok: true } & Explained) | { ok: false; error: string };

// Runs as the user: the policy decides which analysis and cache rows they
// can read, and the cache row is written into their organization.
export async function explain(analysisId: string, target: ExplainTarget): Promise<ExplainResult> {
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Choose an organization first." };
  const supabase = await createServerSupabase();
  // Traces are delivered after the response, so the reader never waits on
  // LangSmith.
  after(flushTraces);
  try {
    const r =
      target.kind === "file"
        ? await explainFile(supabase, orgId, analysisId, target.path)
        : await explainFolder(supabase, orgId, analysisId, target.label, target.paths);
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
