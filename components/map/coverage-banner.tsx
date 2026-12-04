"use client";

import { formatShare, type Count, type CoverageSummary } from "@/lib/map/coverage";

const fmt = (n: number): string => n.toLocaleString("en-US");

function Counts({ items }: { items: Count[] }) {
  return (
    <span className="font-mono">
      {items.map((c, i) => (
        <span key={c.reason}>
          {i > 0 ? ", " : ""}
          {c.reason} {fmt(c.count)}
        </span>
      ))}
    </span>
  );
}

// Collapsing keeps the figure on screen: a partial graph must never be able
// to look complete.
export function CoverageBanner({ coverage, open, onOpen }: { coverage: CoverageSummary; open: boolean; onOpen: (open: boolean) => void }) {
  if (!coverage.partial) return null;
  const c = coverage;
  const lost = c.lostFiles.reduce((n, f) => n + f.count, 0);
  return (
    <div role="status" className="shrink-0 border-b border-border-strong bg-surface-raised px-3 py-1.5 text-xs">
      <div className="flex items-baseline gap-2">
        <span className="font-medium">Partial graph:</span>
        <span>
          <span className="font-mono font-medium">{formatShare(c.share)}</span>{" "}
          <span className="text-text-muted">
            of imports into this repository resolved ({fmt(c.resolved)} of {fmt(c.resolved + c.unresolved)})
            {lost > 0 ? `; ${fmt(lost)} ${lost === 1 ? "file" : "files"} not parsed` : ""}
          </span>
        </span>
        <button type="button" aria-expanded={open} onClick={() => onOpen(!open)} className="ml-auto text-[11px] text-text-muted hover:text-text">
          {open ? "Less" : "Why"}
        </button>
      </div>
      {open ? (
        <div className="mt-1 flex flex-col gap-0.5 text-[11px] text-text-muted">
          {c.unresolved > 0 ? (
            <div>
              {fmt(c.unresolved)} unresolved, so missing from the map: <Counts items={c.unresolvedByReason} />
            </div>
          ) : null}
          {lost > 0 ? (
            <div>
              Files whose imports are missing: <Counts items={c.lostFiles} />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
