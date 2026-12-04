import type { SupabaseClient } from "@supabase/supabase-js";
import { coverageSummary, type CoverageSummary } from "@/lib/map/coverage";
import type { MapEdge, MapFile } from "@/lib/map/view";
import type { Database } from "@/lib/supabase/database.types";
import { dedupeEdges, type ResolvedImport } from "@/parser/graph";

// PostgREST caps a response at 1,000 rows, so a large repository read in
// one request would be silently cut short. Read in pages until one comes
// back short.
const PAGE = 1000;

async function all<T>(what: string, page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(`Loading ${what} failed: ${error.message}`);
    out.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return out;
  }
}

// One-to-one embeds come back as an object or a single-element array
// depending on how PostgREST reads the foreign key.
function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

export interface LoadedMap {
  files: MapFile[];
  edges: MapEdge[];
  coverage: CoverageSummary;
}

// Rows are whatever the policy returns for this analysis; the filter on
// analysis_id picks the analysis, it doesn't authorize anything.
export async function loadMap(supabase: SupabaseClient<Database>, analysisId: string): Promise<LoadedMap> {
  const fileRows = await all("files", (from, to) =>
    supabase
      .from("files")
      .select("id, path, module, lines, parsed, skip_reason, reached_by_framework, file_roles (role), insights (fan_in, fan_out)")
      .eq("analysis_id", analysisId)
      .order("path")
      .range(from, to),
  );
  const edgeRows = await all("imports", (from, to) =>
    supabase
      .from("edges")
      .select("source_file_id, target_file_id, kind, type_only, unresolved_reason")
      .eq("analysis_id", analysisId)
      .order("id")
      .range(from, to),
  );

  const pathOf = new Map(fileRows.map((f) => [f.id, f.path]));
  const files: MapFile[] = fileRows.map((f) => {
    const fans = one(f.insights);
    if (!fans) throw new Error(`${f.path} has no stored fan counts`);
    return {
      path: f.path,
      module: f.module,
      fanIn: fans.fan_in,
      fanOut: fans.fan_out,
      role: one(f.file_roles)?.role ?? null,
      reachedByFramework: f.reached_by_framework,
      lines: f.lines,
      parsed: f.parsed,
      skipReason: f.skip_reason,
    };
  });

  const resolved: ResolvedImport[] = [];
  for (const e of edgeRows) {
    if (e.target_file_id === null) continue;
    const source = pathOf.get(e.source_file_id);
    const target = pathOf.get(e.target_file_id);
    if (source === undefined || target === undefined) throw new Error("A stored import names a file that wasn't returned");
    resolved.push({ source, target, kind: e.kind, typeOnly: e.type_only });
  }
  const edges = dedupeEdges(resolved).map(({ source, target, typeOnly }) => ({ source, target, typeOnly }));

  return {
    files,
    edges,
    coverage: coverageSummary(
      edgeRows.map((e) => ({ unresolvedReason: e.unresolved_reason })),
      files,
    ),
  };
}
