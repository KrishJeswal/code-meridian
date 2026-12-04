"use client";

import { STAGES } from "@/lib/pipeline/stale";
import { useStage, type StageState } from "./use-stage";

const label = (stage: StageState["stage"]) => STAGES.find((s) => s.stage === stage)?.label ?? null;

// A dashboard row's state. Unfinished rows follow their channel, so a run
// started in another tab moves here without a refresh.
export function StageCell({ id, initial, stale, error }: { id: string; initial: StageState; stale: boolean; error: string | null }) {
  const unfinished = initial.status === "queued" || initial.status === "running";
  const { state, channelError } = useStage(id, initial, unfinished && !stale);
  const s = label(state.stage);
  return (
    <>
      {stale ? (
        <>
          stale <span className="text-text-muted">· {state.status}{s ? ` at ${s.toLowerCase()}` : ""}, no progress for over 5 minutes</span>
        </>
      ) : state.status === "failed" ? (
        <>failed{s ? <span className="text-text-muted"> at {s.toLowerCase()}</span> : null}</>
      ) : state.status === "running" && s ? (
        <>
          {s.toLowerCase()}
          {state.message ? <span className="text-text-muted"> · {state.message}</span> : null}
        </>
      ) : (
        state.status
      )}
      {state.status === "failed" && (error ?? state.message) ? (
        <div className="mt-0.5 max-w-[48ch] whitespace-normal text-[11px] leading-snug text-text-muted">{error ?? state.message}</div>
      ) : null}
      {channelError ? <div className="mt-0.5 text-[11px] text-text-muted">Live updates unavailable: {channelError}</div> : null}
    </>
  );
}
