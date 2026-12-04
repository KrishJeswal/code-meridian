"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useBrowserSupabase } from "@/lib/supabase/browser";
import type { AnalysisStatus, Stage } from "@/lib/pipeline/stale";

export interface StageState {
  status: AnalysisStatus;
  stage: Stage | null;
  message: string | null;
}

// Subscribes to the analysis's private channel while it's unfinished. The
// database publishes on every stage move; nothing here polls. A terminal
// status refreshes the server render, which then shows the map or the
// final counts.
export function useStage(id: string, initial: StageState, live: boolean): { state: StageState; channelError: string | null } {
  const supabase = useBrowserSupabase();
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [channelError, setChannelError] = useState<string | null>(null);
  // A refresh brings a newer server render; it replaces whatever arrived
  // live before it.
  const [rendered, setRendered] = useState(initial);
  if (initial.status !== rendered.status || initial.stage !== rendered.stage || initial.message !== rendered.message) {
    setRendered(initial);
    setState(initial);
  }

  useEffect(() => {
    if (!live) return;
    let caughtUp = false;
    const channel = supabase.channel(`analysis:${id}`, { config: { private: true } });
    channel
      .on("broadcast", { event: "stage" }, ({ payload }) => {
        const next = payload as StageState;
        setState(next);
        if (next.status === "complete" || next.status === "failed") router.refresh();
      })
      .subscribe((status, err) => {
        if (status === "SUBSCRIBED") {
          setChannelError(null);
          // A stage that moved between the server render and the subscription
          // was published to nobody; one refresh picks it up.
          if (!caughtUp) {
            caughtUp = true;
            router.refresh();
          }
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setChannelError(err?.message ?? status.toLowerCase().replace("_", " "));
        }
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, live, supabase, router]);

  return { state, channelError };
}
