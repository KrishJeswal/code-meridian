import type { CoverageSummary } from "@/lib/map/coverage";
import type { MapRoute, MapRouteGap } from "@/lib/map/routes";
import type { MapEdge, MapFile } from "@/lib/map/view";
import type { RepoInfo } from "./pane";
import { MapShell } from "./shell";

// The three columns (rail, canvas, detail pane) are fixed from phase 4 on:
// later phases fill them, they don't move them.
export function MapWorkspace(props: { files: MapFile[]; edges: MapEdge[]; repo: RepoInfo; coverage: CoverageSummary; routes: MapRoute[]; routeGaps: MapRouteGap[] }) {
  return <MapShell {...props} />;
}
