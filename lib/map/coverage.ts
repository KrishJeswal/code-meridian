export interface Count {
  reason: string;
  count: number;
}

export interface CoverageSummary {
  resolved: number;
  unresolved: number;
  // resolved / (resolved + unresolved): of the imports that point at a file
  // in this repository, how many the parser found. External packages and
  // assets aren't losses, so they're not in it. 1 when there are none.
  share: number;
  unresolvedByReason: Count[];
  // Files whose imports are missing from the graph. Declaration files are
  // left out: skipping them loses no runtime import.
  lostFiles: Count[];
  partial: boolean;
}

function counts(reasons: Iterable<string>): Count[] {
  const m = new Map<string, number>();
  for (const r of reasons) m.set(r, (m.get(r) ?? 0) + 1);
  return [...m].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

export function coverageSummary(
  imports: readonly { unresolvedReason: string | null }[],
  files: readonly { skipReason: string | null }[],
): CoverageSummary {
  const unresolvedReasons = imports.flatMap((i) => (i.unresolvedReason === null ? [] : [i.unresolvedReason]));
  const unresolved = unresolvedReasons.length;
  const resolved = imports.length - unresolved;
  const lostFiles = counts(files.flatMap((f) => (f.skipReason === null || f.skipReason === "declaration-file" ? [] : [f.skipReason])));
  return {
    resolved,
    unresolved,
    share: imports.length === 0 ? 1 : resolved / imports.length,
    unresolvedByReason: counts(unresolvedReasons),
    lostFiles,
    partial: unresolved > 0 || lostFiles.length > 0,
  };
}

// Rounded down, so 99.96% reads 99.9%, never 100%.
export function formatShare(share: number): string {
  return `${(Math.floor(share * 1000 + 1e-9) / 10).toFixed(1)}%`;
}
