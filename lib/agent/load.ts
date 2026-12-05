import { loadMap } from "@/lib/analysis/load";
import { createScopedSupabase } from "@/lib/supabase/scoped";
import type { AnalysisData } from "./tools";

// Everything the agent's lookups read, read once per question through the
// analysis-scoped token: the database decides what this token may see, so a
// token for one analysis can't read another, or write anything.
export async function loadForAgent(token: string, analysisId: string): Promise<AnalysisData> {
  const db = createScopedSupabase(token);
  const { data: a, error } = await db
    .from("analyses")
    .select("commit_sha, adapter, status, project:projects (repo_owner, repo_name)")
    .eq("id", analysisId)
    .maybeSingle();
  if (error) throw new Error(`The analysis credential was refused: ${error.message}`);
  if (!a || !a.project || a.status !== "complete") throw new Error("That analysis isn't readable with this credential.");
  const map = await loadMap(db, analysisId);
  return { repo: `${a.project.repo_owner}/${a.project.repo_name}`, commit: a.commit_sha, adapter: a.adapter ?? "none", ...map };
}
