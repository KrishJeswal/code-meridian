// Blast radius and dependency chain are one walk: "dependents" follows edges
// backwards (who breaks if this changes), "dependencies" forwards (what this
// needs). Breadth-first with a depth limit, so each file is reported at its
// shortest distance.
export type Direction = "dependents" | "dependencies";

export const DEFAULT_DEPTH = 2;

export interface Reach {
  // levels[0] is one edge away, levels[1] two, and so on; paths sorted.
  levels: string[][];
  // Whether walking one level further would find anything new.
  more: boolean;
}

export function reach(
  edges: readonly { source: string; target: string }[],
  start: string,
  direction: Direction,
  depth: number,
): Reach {
  const next = new Map<string, string[]>();
  for (const e of edges) {
    const [from, to] = direction === "dependencies" ? [e.source, e.target] : [e.target, e.source];
    const list = next.get(from);
    if (list) list.push(to);
    else next.set(from, [to]);
  }

  const seen = new Set([start]);
  const levels: string[][] = [];
  let frontier = [start];
  for (let d = 0; d <= depth && frontier.length > 0; d++) {
    const found: string[] = [];
    for (const p of frontier) {
      for (const q of next.get(p) ?? []) {
        if (seen.has(q)) continue;
        seen.add(q);
        found.push(q);
      }
    }
    // The pass at d === depth only answers whether there is more.
    if (d === depth) return { levels, more: found.length > 0 };
    if (found.length > 0) levels.push(found.sort());
    frontier = found;
  }
  return { levels, more: false };
}
