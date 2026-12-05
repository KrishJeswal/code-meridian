"use client";

import { useState, useTransition } from "react";
import { deleteRepository } from "@/app/(workspace)/actions";

// Two clicks, both in place: the first asks, the second deletes. No browser
// dialog, no modal.
export function DeleteRepository({ projectId, name, blocked }: { projectId: string; name: string; blocked: string | null }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (blocked) {
    return (
      <span title={blocked} className="text-[11px] text-text-faint">
        Delete
      </span>
    );
  }

  if (!asking) {
    return (
      <div className="flex flex-col items-end gap-0.5">
        <button type="button" onClick={() => setAsking(true)} className="text-[11px] text-text-muted hover:text-text">
          Delete
        </button>
        {error ? <span className="max-w-[28ch] text-right text-[11px] leading-snug whitespace-normal text-text-muted">{error}</span> : null}
      </div>
    );
  }

  // Floats over the end of the row, so the question never widens the table.
  return (
    <div className="relative">
      <span className="text-[11px] text-text-faint">Delete</span>
      <div
        role="dialog"
        aria-label={`Delete ${name}`}
        className="absolute top-[-6px] right-[-8px] z-20 flex w-60 flex-col items-end gap-2 rounded-lg border border-border-strong bg-surface-raised p-3 text-right text-[11px] leading-snug whitespace-normal shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)]"
      >
        <span className="text-text-muted">
          Delete <span className="font-mono break-all text-text">{name}</span> and its analysis?
        </span>
        <span className="flex gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => setAsking(false)}
            className="rounded-md px-2 py-0.5 text-text-muted hover:bg-surface-hover hover:text-text"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const r = await deleteRepository(projectId);
                setError(r.error);
                setAsking(false);
              })
            }
            className="rounded-md bg-danger/15 px-2 py-0.5 font-medium text-danger hover:bg-danger/25 disabled:opacity-60"
          >
            {pending ? "Deleting…" : "Delete"}
          </button>
        </span>
      </div>
    </div>
  );
}
