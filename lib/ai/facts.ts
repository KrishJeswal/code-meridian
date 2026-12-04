import type { SupabaseClient } from "@supabase/supabase-js";
import { all, one } from "@/lib/analysis/load";
import type { Database } from "@/lib/supabase/database.types";
import { FRAMEWORK_NAMES } from "@/lib/taxonomy";
import type { FileFacts, FolderFacts, Neighbour } from "./prompts";

export interface StoredFile {
  path: string;
  sha256: string | null;
  exports: string[] | null;
  lines: number | null;
  role: string | null;
  roleSource: "convention" | "model" | null;
}

export interface AnalysisFacts {
  owner: string;
  name: string;
  commit: string;
  branch: string | null;
  framework: string;
  files: Map<string, StoredFile>;
  // Resolved, deduped source → target pairs. The model sees only these.
  edges: [string, string][];
}

// Everything an explanation may be built from, read as the signed-in user
// (the policy decides which analysis is visible), paged past PostgREST's cap.
export async function loadAnalysisFacts(db: SupabaseClient<Database>, analysisId: string): Promise<AnalysisFacts> {
  // Three independent reads, in parallel: this sits in front of every
  // explanation, cached or not.
  const [{ data: a, error }, rows, edgeRows] = await Promise.all([
    db
      .from("analyses")
      .select("commit_sha, branch, adapter, status, project:projects (repo_owner, repo_name)")
      .eq("id", analysisId)
      .maybeSingle(),
    all("files", (from, to) =>
      db.from("files").select("id, path, sha256, exports, lines, file_roles (role, source)").eq("analysis_id", analysisId).order("path").range(from, to),
    ),
    all("imports", (from, to) =>
      db
        .from("edges")
        .select("id, source_file_id, target_file_id")
        .eq("analysis_id", analysisId)
        .not("target_file_id", "is", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  if (error) throw new Error(`Loading the analysis failed: ${error.message}`);
  if (!a || !a.project || a.status !== "complete" || !a.commit_sha) throw new Error("This analysis isn't complete.");
  const pathOf = new Map(rows.map((r) => [r.id, r.path]));
  const seen = new Set<string>();
  const edges: [string, string][] = [];
  for (const e of edgeRows) {
    const s = pathOf.get(e.source_file_id);
    const t = e.target_file_id ? pathOf.get(e.target_file_id) : undefined;
    if (!s || !t) continue;
    const k = `${s}\n${t}`;
    if (!seen.has(k)) {
      seen.add(k);
      edges.push([s, t]);
    }
  }
  return {
    owner: a.project.repo_owner,
    name: a.project.repo_name,
    commit: a.commit_sha,
    branch: a.branch,
    framework: !a.adapter || a.adapter === "none" ? "TypeScript/JavaScript" : (FRAMEWORK_NAMES[a.adapter] ?? a.adapter),
    files: new Map(
      rows.map((r) => [r.path, { path: r.path, sha256: r.sha256, exports: r.exports, lines: r.lines, role: one(r.file_roles)?.role ?? null, roleSource: one(r.file_roles)?.source ?? null }]),
    ),
    edges,
  };
}

function neighbour(f: AnalysisFacts, path: string): Neighbour {
  const s = f.files.get(path);
  return { path, role: s?.role ?? null, exports: s?.exports ?? null };
}

export function fileFacts(f: AnalysisFacts, path: string): FileFacts {
  const file = f.files.get(path);
  if (!file) throw new Error(`${path} isn't in this analysis.`);
  if (!file.sha256) throw new Error(`${path} has no stored content hash; re-run the analysis.`);
  const imports = [...new Set(f.edges.filter(([s]) => s === path).map(([, t]) => t))].sort();
  const importedBy = [...new Set(f.edges.filter(([, t]) => t === path).map(([s]) => s))].sort();
  return {
    repo: `${f.owner}/${f.name}`,
    commit: f.commit,
    framework: f.framework,
    path,
    role: file.role,
    lines: file.lines,
    sha256: file.sha256,
    exports: file.exports,
    imports: imports.map((p) => neighbour(f, p)),
    importedBy: importedBy.map((p) => neighbour(f, p)),
  };
}

export function folderFacts(f: AnalysisFacts, label: string, paths: readonly string[]): FolderFacts {
  const members = [...new Set(paths)].sort();
  const inside = new Set(members);
  for (const p of members) if (!f.files.has(p)) throw new Error(`${p} isn't in this analysis.`);
  return {
    repo: `${f.owner}/${f.name}`,
    commit: f.commit,
    framework: f.framework,
    label,
    members: members.map((p) => {
      const s = f.files.get(p);
      return { path: p, role: s?.role ?? null, lines: s?.lines ?? null, sha256: s?.sha256 ?? "", exports: s?.exports ?? null };
    }),
    inbound: f.edges.filter(([s, t]) => !inside.has(s) && inside.has(t)),
    outbound: f.edges.filter(([s, t]) => inside.has(s) && !inside.has(t)),
  };
}
