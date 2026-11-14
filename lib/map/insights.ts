import { stronglyConnected } from "./scc";
import type { MapEdge, MapFile } from "./view";

export const LONG_LINES = 500;

// Every insight is a fact about the edge list and says so in one fixed
// sentence. No model finds or describes any of them.
export const INSIGHT_TEXT = {
  unimported: "Nothing in the repository imports these, and no framework convention loads them.",
  hubs: "More files import each of these than is usual for this repository.",
  cycles: "Each file imports the next, and the last imports the first.",
  long: `Each is longer than ${LONG_LINES} lines.`,
} as const;

// Tukey's far-out fence. "Unusual" is relative to the repository, so the
// same rule holds for fifty files or two thousand.
const FENCE_IQR = 3;

export interface LoopStep {
  path: string;
  // The import from this file to the next one in the loop is type-only.
  typeOnly: boolean;
}

export interface Cycle {
  // Every file that can reach every other; the loop is one way round them.
  members: string[];
  loop: LoopStep[];
}

export interface Insights {
  unimported: MapFile[];
  hubs: MapFile[];
  hubFence: number;
  cycles: Cycle[];
  long: MapFile[];
}

const byPath = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// A file nothing imports is only worth pointing at if nothing else reaches
// it either. Pages, routes, config and tests are loaded by convention, and
// the import graph can't see that. Skipped files are left out: nothing was
// read from them.
export function unimported(files: readonly MapFile[]): MapFile[] {
  return files
    .filter((f) => f.parsed && f.fanIn === 0 && !f.reachedByFramework)
    .sort((a, b) => b.fanOut - a.fanOut || byPath(a.path, b.path));
}

function quantile(sorted: readonly number[], p: number): number {
  return sorted.length === 0 ? 0 : sorted[Math.floor(p * (sorted.length - 1))];
}

export function hubFence(files: readonly MapFile[]): number {
  const fans = files.filter((f) => f.parsed).map((f) => f.fanIn).sort((a, b) => a - b);
  const q1 = quantile(fans, 0.25);
  const q3 = quantile(fans, 0.75);
  return q3 + FENCE_IQR * (q3 - q1);
}

export function hubs(files: readonly MapFile[], fence: number): MapFile[] {
  return files
    .filter((f) => f.parsed && f.fanIn > fence)
    .sort((a, b) => b.fanIn - a.fanIn || byPath(a.path, b.path));
}

export function longFiles(files: readonly MapFile[]): MapFile[] {
  return files
    .filter((f) => f.parsed && (f.lines ?? 0) > LONG_LINES)
    .sort((a, b) => (b.lines ?? 0) - (a.lines ?? 0) || byPath(a.path, b.path));
}

// One concrete loop per strongly connected group, so it can be walked by
// hand: the shortest way from the group's first path back to itself, found
// breadth-first inside the group. Iterative throughout.
export function cycles(files: readonly MapFile[], edges: readonly MapEdge[]): Cycle[] {
  const component = stronglyConnected(files.map((f) => f.path), edges);
  const groups = new Map<number, string[]>();
  for (const [path, c] of component) {
    const g = groups.get(c);
    if (g) g.push(path);
    else groups.set(c, [path]);
  }

  const out = new Map<string, MapEdge[]>();
  for (const e of edges) {
    if (component.get(e.source) !== component.get(e.target)) continue;
    const list = out.get(e.source);
    if (list) list.push(e);
    else out.set(e.source, [e]);
  }

  const result: Cycle[] = [];
  for (const members of groups.values()) {
    members.sort(byPath);
    const start = members[0];
    const selfLoop = (out.get(start) ?? []).find((e) => e.target === start);
    if (members.length === 1 && !selfLoop) continue;
    if (selfLoop) {
      result.push({ members, loop: [{ path: start, typeOnly: selfLoop.typeOnly }] });
      continue;
    }

    // Edges sorted by target so the loop found is the same on every run.
    const via = new Map<string, MapEdge>();
    const queue = [start];
    let closing: MapEdge | undefined;
    for (let i = 0; i < queue.length && !closing; i++) {
      for (const e of [...(out.get(queue[i]) ?? [])].sort((a, b) => byPath(a.target, b.target))) {
        if (e.target === start) {
          closing = e;
          break;
        }
        if (via.has(e.target)) continue;
        via.set(e.target, e);
        queue.push(e.target);
      }
    }
    if (!closing) throw new Error(`no loop back to ${start} inside its own component`);

    const loop: LoopStep[] = [{ path: closing.source, typeOnly: closing.typeOnly }];
    for (let p = closing.source; p !== start; ) {
      const e = via.get(p);
      if (!e) throw new Error(`loop through ${start} broke at ${p}`);
      loop.unshift({ path: e.source, typeOnly: e.typeOnly });
      p = e.source;
    }
    result.push({ members, loop });
  }
  return result.sort((a, b) => b.members.length - a.members.length || byPath(a.members[0], b.members[0]));
}

export function insights(files: readonly MapFile[], edges: readonly MapEdge[]): Insights {
  const fence = hubFence(files);
  return {
    unimported: unimported(files),
    hubs: hubs(files, fence),
    hubFence: fence,
    cycles: cycles(files, edges),
    long: longFiles(files),
  };
}
