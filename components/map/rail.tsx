"use client";

import { useMemo } from "react";
import { FRAMEWORK_NAMES, MODEL_KEY, UNCLASSIFIED, railRows } from "@/lib/taxonomy";
import type { MapFile } from "@/lib/map/view";

export function categoryOf(file: MapFile): string {
  if (file.role === null) return UNCLASSIFIED;
  return file.roleSource === "model" ? MODEL_KEY + file.role : file.role;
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
  const rows = useMemo(
    () => railRows(adapter, files.map((f) => (f.role === null ? null : categoryOf(f)))),
    [adapter, files],
  );

  return (
    <nav aria-label="File categories" className="flex flex-col overflow-y-auto border-r border-border bg-surface-sunken pb-3">
      <h2 className="flex items-baseline justify-between px-4 pt-4 pb-2 text-[11px] font-medium text-text-muted">
        <span>File roles</span>
        <span>{FRAMEWORK_NAMES[adapter] ?? adapter}</span>
      </h2>
      <ul className="flex flex-col gap-px px-2">
        {rows.map((row) => {
          const key = row.role ?? UNCLASSIFIED;
          const on = category === key;
          const empty = row.count === 0;
          return (
            <li key={key}>
              {row.group === "model" ? (
                <h3 className="mt-3 border-t border-border px-2 pt-3 pb-1.5 text-[11px] font-medium text-text-muted">Labelled by the model</h3>
              ) : null}
              <button
                type="button"
                aria-pressed={on}
                disabled={empty}
                onClick={() => onCategory(on ? null : key)}
                className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left ${
                  on ? "bg-accent/12 text-accent" : empty ? "text-text-faint" : "hover:bg-surface-hover"
                }`}
              >
                <span aria-hidden className={`size-2 shrink-0 rounded-full ${on ? "bg-accent" : empty ? "bg-border-strong" : "bg-text-faint"}`} />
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
