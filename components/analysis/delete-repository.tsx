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

  return (
    <div className="flex flex-col items-end gap-0.5 text-[11px]">
      <span className="text-text-muted">
        Delete <span className="font-mono text-text">{name}</span> and its analysis?
      </span>
      <span className="flex gap-3">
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
          className="font-medium text-text hover:text-accent disabled:opacity-60"
        >
          {pending ? "Deleting…" : "Delete"}
        </button>
        <button type="button" disabled={pending} onClick={() => setAsking(false)} className="text-text-muted hover:text-text">
          Cancel
        </button>
      </span>
    </div>
  );
}
