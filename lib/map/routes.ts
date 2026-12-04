export interface MapRoute {
  file: string;
  method: string;
  path: string;
  line: number;
}

export interface MapRouteGap {
  file: string;
  line: number;
  reason: string;
  detail: string;
}

const METHOD_ORDER = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "ALL"];

// By path, then method in the order HTTP lists them, so one path's methods
// sit together.
export function sortRoutes(routes: MapRoute[]): MapRoute[] {
  return [...routes].sort(
    (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0) || METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method) || (a.file < b.file ? -1 : 1),
  );
}

export interface GapGroup {
  reason: string;
  detail: string;
  count: number;
}

// Gaps grouped by reason, largest first; the first file's detail stands for
// the group.
export function gapGroups(gaps: readonly MapRouteGap[]): GapGroup[] {
  const m = new Map<string, GapGroup>();
  for (const g of gaps) {
    const e = m.get(g.reason) ?? { reason: g.reason, detail: g.detail, count: 0 };
    e.count++;
    m.set(g.reason, e);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}
