"use client";

import { useActionState } from "react";
import { startAnalysis, type StartState } from "@/app/(workspace)/actions";

const initial: StartState = { error: null };

export function AnalyseForm() {
  const [state, action, pending] = useActionState(startAnalysis, initial);
  return (
    <form action={action} className="flex min-w-0 items-center gap-2">
      {state.error ? (
        <span role="alert" className="truncate text-[11px] text-text-muted">
          {state.error}
        </span>
      ) : null}
      <input
        name="url"
        type="text"
        required
        spellCheck={false}
        autoComplete="off"
        placeholder="github.com/owner/repository"
        aria-label="Public GitHub repository URL"
        className="h-7 w-80 rounded-sm border border-border-strong bg-surface-sunken px-2 font-mono text-xs placeholder:text-text-faint focus:border-accent focus:outline-none"
      />
      <button
        type="submit"
        disabled={pending}
        className="h-7 rounded-sm bg-accent px-3 text-xs font-medium text-accent-contrast disabled:opacity-60"
      >
        {pending ? "Starting…" : "Analyse"}
      </button>
    </form>
  );
}
