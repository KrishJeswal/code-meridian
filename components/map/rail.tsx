"use client";

import { useMemo } from "react";
import { FRAMEWORK_NAMES, UNCLASSIFIED, railRows } from "@/lib/taxonomy";
import type { MapFile } from "@/lib/map/view";

export function categoryOf(file: MapFile): string {
  return file.role ?? UNCLASSIFIED;
}

// The framework's categories in their fixed reading order, zero counts
// included, so a repository always presents them in the same places.
// Clicking one dims everything outside it on the map; again clears it.
export function Rail({
  files,
  adapter,
  category,
  onCategory,
}: {
  files: readonly MapFile[];
  adapter: string;
  category: string | null;
  onCategory: (category: string | null) => void;
}) {
  const rows = useMemo(() => railRows(adapter, files.map((f) => f.role)), [adapter, files]);

  return (
    <nav aria-label="File categories" className="flex flex-col overflow-y-auto border-r border-border bg-surface-raised">
      <h2 className="flex items-baseline justify-between px-3 pt-3 pb-1.5 text-[11px] text-text-muted">
        <span>File roles</span>
        <span>{FRAMEWORK_NAMES[adapter] ?? adapter}</span>
      </h2>
      <ul className="flex flex-col">
        {rows.map((row) => {
          const key = row.role ?? UNCLASSIFIED;
          const on = category === key;
          const empty = row.count === 0;
          return (
            <li key={key}>
              <button
                type="button"
                aria-pressed={on}
                disabled={empty}
                onClick={() => onCategory(on ? null : key)}
                className={`flex h-7 w-full items-center gap-2 px-3 text-left ${
                  on ? "bg-accent/12 text-accent" : empty ? "text-text-faint" : "hover:bg-surface-sunken"
                }`}
              >
                <span aria-hidden className={`size-2 shrink-0 rounded-[2px] ${on ? "bg-accent" : empty ? "bg-border-strong" : "bg-text-faint"}`} />
                <span className="min-w-0 flex-1 truncate">{row.label}</span>
                <span className={`font-mono text-xs ${on ? "text-accent" : empty ? "text-text-faint" : "text-text-muted"}`}>{row.count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
