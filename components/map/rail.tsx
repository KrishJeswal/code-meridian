"use client";

import { useMemo } from "react";
import { UNCLASSIFIED } from "@/lib/map/summary";
import type { MapFile } from "@/lib/map/view";

export function categoryOf(file: MapFile): string {
  return file.role ?? UNCLASSIFIED;
}

// Categories are the parser's file roles as they stand. Clicking one dims
// everything outside it on the map; clicking it again clears that.
export function Rail({
  files,
  category,
  onCategory,
}: {
  files: readonly MapFile[];
  category: string | null;
  onCategory: (category: string | null) => void;
}) {
  const rows = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of files) counts.set(categoryOf(f), (counts.get(categoryOf(f)) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  }, [files]);

  return (
    <nav aria-label="File categories" className="flex flex-col border-r border-border bg-surface-raised">
      <h2 className="px-3 pt-3 pb-1.5 text-[11px] text-text-muted">File roles</h2>
      <ul className="flex flex-col">
        {rows.map(([name, count]) => {
          const on = category === name;
          return (
            <li key={name}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onCategory(on ? null : name)}
                className={`flex h-7 w-full items-center gap-2 px-3 text-left ${
                  on ? "bg-accent/12 text-accent" : "hover:bg-surface-sunken"
                }`}
              >
                <span aria-hidden className={`size-2 shrink-0 rounded-[2px] ${on ? "bg-accent" : "bg-text-faint"}`} />
                <span className="min-w-0 flex-1 truncate">{name}</span>
                <span className={`font-mono text-xs ${on ? "text-accent" : "text-text-muted"}`}>{count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
