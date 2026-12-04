import { analysisIdOf } from "@/lib/agent/token";
import { TOOL_NAMES, runTool, type AnalysisData, type ToolName } from "@/lib/agent/tools";
import { loadMap } from "@/lib/analysis/load";
import { createScopedSupabase } from "@/lib/supabase/scoped";

// The read-only surface the agent's tools call. There is no signed-in user:
// the caller presents an analysis-scoped token, and the database decides
// what it may read. A forged or expired token reads nothing.
export async function POST(req: Request, { params }: { params: Promise<{ tool: string }> }) {
  const { tool } = await params;
  if (!(TOOL_NAMES as readonly string[]).includes(tool)) return Response.json({ error: `Unknown tool "${tool}".` }, { status: 404 });
  const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  const analysisId = token ? analysisIdOf(token) : null;
  if (!token || !analysisId) return Response.json({ error: "Missing analysis credential." }, { status: 401 });

  const db = createScopedSupabase(token);
  const { data: a, error } = await db
    .from("analyses")
    .select("commit_sha, adapter, status, project:projects (repo_owner, repo_name)")
    .eq("id", analysisId)
    .maybeSingle();
  if (error) return Response.json({ error: `The credential was refused: ${error.message}` }, { status: 401 });
  if (!a || !a.project || a.status !== "complete") return Response.json({ error: "That analysis isn't readable with this credential." }, { status: 404 });

  const args = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const map = await loadMap(db, analysisId);
  const data: AnalysisData = {
    repo: `${a.project.repo_owner}/${a.project.repo_name}`,
    commit: a.commit_sha,
    adapter: a.adapter ?? "none",
    ...map,
  };
  return Response.json(runTool(data, tool as ToolName, args));
}
