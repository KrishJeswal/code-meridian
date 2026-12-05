"use client";

import { STAGES } from "@/lib/pipeline/stale";
import { useStage, type StageState } from "./use-stage";

export interface ProgressProps {
  id: string;
  repo: string;
  commit: string | null;
  initial: StageState;
  error: string | null;
  stale: boolean;
  rerun: () => Promise<void>;
}

export function Progress({ id, repo, commit, initial, error, stale, rerun }: ProgressProps) {
  const unfinished = initial.status === "queued" || initial.status === "running";
  const { state, channelError } = useStage(id, initial, unfinished && !stale);
  const failed = state.status === "failed";
  const at = STAGES.findIndex((s) => s.stage === state.stage);

  return (
    <section className="mx-auto flex max-w-xl flex-col gap-5 px-6 py-14">
      <div className="flex items-baseline gap-3">
        <h1 className="font-mono text-[15px] font-semibold tracking-[-0.01em]">{repo}</h1>
        {commit ? <span className="font-mono text-[11px] text-text-faint">{commit.slice(0, 7)}</span> : null}
      </div>

      <ol className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface-raised">
        {STAGES.map((s, i) => {
          const done = state.status === "running" ? i < at : failed ? i < at : false;
          const current = i === at && (state.status === "running" || failed);
          return (
            <li key={s.stage} className="flex min-h-10 items-baseline gap-3 border-b border-border px-4 py-2.5 last:border-b-0">
              <span className="w-4 shrink-0 font-mono text-xs text-text-muted" aria-hidden>
                {done ? "✓" : current ? (failed ? "×" : "›") : ""}
              </span>
              <span className={`w-12 shrink-0 text-xs ${current ? "font-medium text-text" : done ? "text-text-muted" : "text-text-faint"}`}>
                {s.label}
              </span>
              {current ? (
                <span className="min-w-0 text-xs leading-snug text-text-muted">
                  {failed ? (error ?? state.message) : state.message}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>

      <p className="text-xs text-text-muted">
        {failed
          ? `Failed while ${state.stage ?? "starting"}. Nothing was stored.`
          : stale
            ? "No stage has moved for over 5 minutes. The run stopped without recording a failure."
            : state.status === "queued"
              ? "Queued. Waiting for the run to start."
              : "Running. The stage updates as it moves."}
      </p>
      {channelError ? <p className="text-xs text-text-muted">Live updates unavailable: {channelError}</p> : null}

      {failed || stale ? (
        <form action={rerun}>
          <button type="submit" className="h-8 rounded-md bg-accent px-3.5 text-xs font-medium text-accent-contrast hover:brightness-110">
            Re-run analysis
          </button>
        </form>
      ) : null}
    </section>
  );
}
