// Nothing has a queue or a timeout, so a server that stops mid-run leaves a
// row that would say "parsing" forever. A run whose stage hasn't moved in
// this long is shown as stale, and can be re-run.
export const STALE_AFTER_MS = 5 * 60 * 1000;

export type AnalysisStatus = "queued" | "running" | "complete" | "failed";

export function isStale(
  a: { status: AnalysisStatus; stage_at: string | null; created_at: string },
  now: number,
): boolean {
  if (a.status !== "queued" && a.status !== "running") return false;
  return now - Date.parse(a.stage_at ?? a.created_at) > STALE_AFTER_MS;
}

export const STAGES = [
  { stage: "fetching", label: "Fetch" },
  { stage: "selecting", label: "Select" },
  { stage: "parsing", label: "Parse" },
  { stage: "storing", label: "Store" },
  { stage: "classifying", label: "Classify" },
] as const;

export type Stage = (typeof STAGES)[number]["stage"];

// For server renders, which are per request: the clock is read where the
// row is judged, not held in a component.
export function isStaleNow(a: Parameters<typeof isStale>[0]): boolean {
  return isStale(a, Date.now());
}
