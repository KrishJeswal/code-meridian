import { formatShare, type CoverageSummary } from "@/lib/map/coverage";
import { reach, type Direction } from "@/lib/map/reach";
import type { MapRoute, MapRouteGap } from "@/lib/map/routes";
import { fileDetail, repoSummary } from "@/lib/map/summary";
import { buildModel, type MapEdge, type MapFile } from "@/lib/map/view";
import { FRAMEWORK_NAMES } from "@/lib/taxonomy";

// The agent's six tools, as pure functions over one stored analysis. They
// call the same graph functions that draw the canvas (repoSummary, fileDetail,
// reach); nothing here reimplements them. The agent picks a starting file and
// a direction; the walk does the walking. No tool can assert a relationship
// that isn't an edge in the analysis.

export interface AnalysisData {
  repo: string;
  commit: string | null;
  adapter: string;
  files: MapFile[];
  edges: MapEdge[];
  routes: MapRoute[];
  routeGaps: MapRouteGap[];
  coverage: CoverageSummary;
}

const MAX_LIST = 50;

// A path the analysis doesn't have is reported, with the closest real ones,
// never guessed at.
function unknownPath(d: AnalysisData, path: string) {
  const needle = path.split("/").pop()?.toLowerCase() ?? path.toLowerCase();
  const near = d.files.filter((f) => f.path.toLowerCase().includes(needle)).slice(0, 10).map((f) => f.path);
  return { error: `No file at exactly "${path}" in this analysis.`, similarPaths: near };
}

const role = (f: MapFile) => (f.role === null ? null : f.roleSource === "model" ? `${f.role} (labelled by model)` : f.role);

export function summary(d: AnalysisData) {
  const s = repoSummary(d.files);
  const roles = new Map<string, number>();
  for (const f of d.files) roles.set(role(f) ?? "unidentified", (roles.get(role(f) ?? "unidentified") ?? 0) + 1);
  return {
    repository: d.repo,
    commit: d.commit?.slice(0, 7) ?? null,
    framework: FRAMEWORK_NAMES[d.adapter] ?? d.adapter,
    files: d.files.length,
    importEdges: d.edges.length,
    routes: d.routes.length,
    importsResolved: d.coverage.resolved + d.coverage.unresolved === 0 ? "no imports into the repository" : formatShare(d.coverage.share),
    filesByRole: Object.fromEntries([...roles].sort((a, b) => b[1] - a[1])),
    mostImported: s.mostImported.map((r) => ({ path: r.path, importedBy: r.count })),
    importedByNothing: s.unimported.map((r) => ({ path: r.path, imports: r.count })),
  };
}

export function searchFiles(d: AnalysisData, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return { error: "Give part of a path to search for." };
  const hits = d.files.filter((f) => f.path.toLowerCase().includes(q));
  return {
    query,
    total: hits.length,
    files: hits.slice(0, MAX_LIST).map((f) => ({ path: f.path, role: role(f), importedBy: f.fanIn, imports: f.fanOut })),
    ...(hits.length > MAX_LIST ? { note: `Showing ${MAX_LIST} of ${hits.length}; narrow the query.` } : {}),
  };
}

export function filesByRole(d: AnalysisData, wanted: string) {
  const w = wanted.trim().toLowerCase();
  const hits = d.files.filter((f) => f.role?.toLowerCase() === w);
  if (hits.length === 0) {
    const available = [...new Set(d.files.flatMap((f) => (f.role ? [f.role] : [])))].sort();
    return { error: `No files with the role "${wanted}".`, rolesInThisAnalysis: available };
  }
  return {
    role: wanted,
    total: hits.length,
    files: hits.slice(0, MAX_LIST).map((f) => ({ path: f.path, labelledBy: f.roleSource === "model" ? "model" : "convention" })),
    ...(hits.length > MAX_LIST ? { note: `Showing ${MAX_LIST} of ${hits.length}.` } : {}),
  };
}

export function neighbours(d: AnalysisData, path: string) {
  const detail = fileDetail(buildModel(d.files, d.edges), path);
  if (!detail) return unknownPath(d, path);
  return {
    path,
    role: role(detail.file),
    lines: detail.file.lines,
    imports: detail.imports.map((n) => ({ path: n.path, typeOnly: n.typeOnly })),
    importedBy: detail.importedBy.map((n) => ({ path: n.path, typeOnly: n.typeOnly })),
  };
}

export function walk(d: AnalysisData, path: string, direction: Direction, depth: number) {
  if (!d.files.some((f) => f.path === path)) return unknownPath(d, path);
  const levels = Math.min(Math.max(Math.round(depth) || 2, 1), 4);
  const r = reach(d.edges, path, direction, levels);
  return {
    path,
    direction: direction === "dependents" ? "files that depend on it (what breaks if it changes)" : "files it depends on",
    depth: levels,
    levels: r.levels.map((files, i) => ({ stepsAway: i + 1, files })),
    total: r.levels.reduce((n, l) => n + l.length, 0),
    moreBeyondDepth: r.more,
  };
}

export function routeTable(d: AnalysisData) {
  return {
    total: d.routes.length,
    routes: d.routes.map((r) => ({ method: r.method, path: r.path, file: r.file })),
    notShown: d.routeGaps.length ? `${d.routeGaps.length} route declarations whose method or full path the code doesn't settle are not listed.` : null,
    ...(d.adapter === "none" ? { note: "No framework was detected, so no routes were read." } : {}),
  };
}

export const TOOL_NAMES = ["summary", "search_files", "files_by_role", "neighbours", "walk", "routes"] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

// One dispatcher for the HTTP surface; arguments are checked here, since
// they come from a model.
export function runTool(d: AnalysisData, name: ToolName, args: Record<string, unknown>): unknown {
  const str = (k: string) => (typeof args[k] === "string" ? (args[k] as string) : "");
  switch (name) {
    case "summary":
      return summary(d);
    case "search_files":
      return searchFiles(d, str("query"));
    case "files_by_role":
      return filesByRole(d, str("role"));
    case "neighbours":
      return neighbours(d, str("path"));
    case "walk":
      return walk(d, str("path"), str("direction") === "dependencies" ? "dependencies" : "dependents", Number(args.depth ?? 2));
    case "routes":
      return routeTable(d);
  }
}
