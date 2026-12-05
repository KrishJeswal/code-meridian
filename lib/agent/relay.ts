// What the browser receives from /api/ask: one JSON object per line, in the
// order things happened. Tool calls arrive as they're made, so a 20-second
// answer is never a silent spinner.
export type AskEvent =
  | { type: "call"; id: string; name: string; args: Record<string, unknown> }
  | { type: "result"; id: string; name: string; summary: string }
  | { type: "answer"; text: string }
  | { type: "error"; message: string }
  | { type: "done" };

// A one-line account of a lookup's result, for the step list. The full
// result stays with the agent.
export function summariseResult(name: string, raw: string): string {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return raw.slice(0, 80);
  }
  if (typeof j.error === "string") return j.error;
  const n = (k: string) => (typeof j[k] === "number" ? (j[k] as number) : Array.isArray(j[k]) ? (j[k] as unknown[]).length : 0);
  switch (name) {
    case "summary":
      return `${n("files")} files, ${n("importEdges")} import edges, ${n("routes")} routes`;
    case "search_files":
    case "files_by_role":
      return `${n("total")} ${n("total") === 1 ? "file" : "files"}`;
    case "neighbours":
      return `imports ${n("imports")}, imported by ${n("importedBy")}`;
    case "walk":
      return `${n("total")} files within ${n("levels")} ${n("levels") === 1 ? "step" : "steps"}`;
    case "routes":
      return `${n("total")} routes`;
    default:
      return "done";
  }
}

// The free tier's rate limit is the most likely failure; it gets a sentence
// a person can act on rather than a provider error dump.
export function humanError(raw: string): string {
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) return "The model's free tier allows 15 requests a minute and that's used up. Try again in a minute.";
  if (/503|UNAVAILABLE|high demand/i.test(raw)) return "The model is overloaded right now. Try again shortly.";
  return raw.length > 300 ? `${raw.slice(0, 300)}…` : raw;
}
