import { auth } from "@clerk/nextjs/server";
import { after } from "next/server";
import { parseRepoUrl } from "@/lib/pipeline/repo-url";
import { runAnalysis } from "@/lib/pipeline/run";
import { createServerSupabase } from "@/lib/supabase/server";

const UNIQUE_VIOLATION = "23505";

// Starts an analysis of a pasted URL, or finds the one that exists: one per
// repository, so the same URL always lands on the same analysis. Runs as
// the user; the policies decide which organization it lands in. Used by the
// dashboard form and by /start (the landing page's hero, after sign-in).
export async function beginAnalysis(input: string): Promise<{ id: string } | { error: string }> {
  const ref = parseRepoUrl(input);
  if ("error" in ref) return { error: ref.error };
  const { orgId, userId } = await auth();
  if (!orgId || !userId) return { error: "Choose an organization first." };
  const supabase = await createServerSupabase();

  const findProject = () =>
    supabase.from("projects").select("id").eq("repo_owner", ref.owner).eq("repo_name", ref.name).maybeSingle();
  let project = await findProject();
  if (project.error) return { error: `Looking up the repository failed: ${project.error.message}` };
  if (!project.data) {
    const made = await supabase.from("projects").insert({ org_id: orgId, repo_owner: ref.owner, repo_name: ref.name });
    if (made.error && made.error.code !== UNIQUE_VIOLATION) return { error: `Adding the repository failed: ${made.error.message}` };
    project = await findProject();
    if (project.error || !project.data) return { error: `Adding the repository failed: ${project.error?.message ?? "not visible after insert"}` };
  }
  const projectId = project.data.id;

  const findAnalysis = () => supabase.from("analyses").select("id").eq("project_id", projectId).maybeSingle();
  const existing = await findAnalysis();
  if (existing.error) return { error: `Looking up the analysis failed: ${existing.error.message}` };
  if (existing.data) return { id: existing.data.id };

  const made = await supabase.from("analyses").insert({ org_id: orgId, project_id: projectId, created_by: userId });
  if (made.error) {
    if (made.error.code !== UNIQUE_VIOLATION) return { error: `Starting the analysis failed: ${made.error.message}` };
    const raced = await findAnalysis();
    return raced.data ? { id: raced.data.id } : { error: `Starting the analysis failed: ${raced.error?.message ?? "not visible after insert"}` };
  }
  const created = await findAnalysis();
  if (created.error || !created.data) return { error: `Starting the analysis failed: ${created.error?.message ?? "not visible after insert"}` };
  const id = created.data.id;
  after(() => runAnalysis(id, ref));
  return { id };
}
