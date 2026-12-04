// Gemini's free tier allows 15 requests a minute per model, and asks for a
// ~50s wait when exceeded, longer than the SDK's own backoff. Evals make many
// calls in a row, so every model call they make waits its turn here: starts
// at least 4.3s apart, which stays under 15 a minute.
const GAP_MS = 4300;
let next = 0;

export async function paced<T>(call: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const at = Math.max(now, next);
  next = at + GAP_MS;
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
  return call();
}
