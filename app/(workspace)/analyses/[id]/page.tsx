import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Progress } from "@/components/analysis/progress";
import { MapWorkspace } from "@/components/map/workspace";
import { tracingStatus } from "@/lib/ai/client";
import { loadMap } from "@/lib/analysis/load";
import { isStaleNow } from "@/lib/pipeline/stale";
import { createServerSupabase } from "@/lib/supabase/server";
import { rerunAnalysis } from "../../actions";

// The analysis runs in after() inside this request's function, so this is
// its time budget: Vercel Hobby's maximum. A run cut off here is left
// unfinished and shows as stale on the dashboard after five minutes.
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Analysis({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const supabase = await createServerSupabase();
  // Another organization's analysis isn't hidden here: the policy doesn't
  // return it, so it's a 404 like one that never existed.
  const { data: a, error } = await supabase
    .from("analyses")
    .select("id, status, stage, stage_message, stage_at, error, created_at, commit_sha, adapter, imports_total, classify_note, project:projects (repo_owner, repo_name)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Loading the analysis failed: ${error.message}`);
  if (!a || !a.project) notFound();

  const repo = `${a.project.repo_owner}/${a.project.repo_name}`;
  const rerun = rerunAnalysis.bind(null, a.id);

  if (a.status !== "complete") {
    return (
      <Progress
        id={a.id}
        repo={repo}
        commit={a.commit_sha}
        initial={{ status: a.status, stage: a.stage, message: a.stage_message }}
        error={a.error}
        stale={isStaleNow(a)}
        rerun={rerun}
      />
    );
  }

  if (a.adapter === null || a.imports_total === null) throw new Error("A complete analysis is missing its adapter or import count");
  const map = await loadMap(supabase, a.id);
  return (
    <MapWorkspace
      files={map.files}
      edges={map.edges}
      coverage={map.coverage}
      routes={map.routes}
      routeGaps={map.routeGaps}
      repo={{
        analysisId: a.id,
        tracing: tracingStatus(),
        classifyNote: a.classify_note,
        name: repo,
        commit: a.commit_sha,
        adapter: a.adapter,
        importsTotal: a.imports_total,
        importsResolved: map.coverage.resolved,
        rerun,
      }}
    />
  );
}

export default function AnalysisPage({ params }: PageProps<"/analyses/[id]">) {
  return (
    <Suspense fallback={<p className="px-3 py-8 text-text-muted">Loading the analysis…</p>}>
      <Analysis params={params} />
    </Suspense>
  );
}
