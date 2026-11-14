import type { MapEdge, MapFile } from "@/lib/map/view";
import type { RepoInfo } from "./pane";
import { MapShell } from "./shell";

// The three columns (rail, canvas, detail pane) are fixed from phase 4 on:
// later phases fill them, they don't move them.
export function MapWorkspace({ files, edges, repo }: { files: MapFile[]; edges: MapEdge[]; repo: RepoInfo }) {
  return <MapShell files={files} edges={edges} repo={repo} />;
}
