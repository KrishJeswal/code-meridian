import { auth } from "@clerk/nextjs/server";
import { eventsFromUpdate, humanError, type AskEvent } from "@/lib/agent/relay";
import { mintAnalysisToken } from "@/lib/agent/token";
import { createServerSupabase } from "@/lib/supabase/server";

// The entry point to the agent. It proves the asker can read the analysis
// (the analyses policy decides), mints the analysis-scoped credential, opens
// or continues a conversation bound to this analysis and user, and relays
// the agent's stream back as simple events. The agent is a separate process:
// when it's down, this route says so and nothing else in the app is touched.
const AGENT_URL = process.env.AGENT_URL ?? "http://localhost:2024";
const ASSISTANT = "agent";

interface Body {
  analysisId?: unknown;
  threadId?: unknown;
  message?: unknown;
  selected?: unknown;
}

const unreachable = (detail: string) =>
  Response.json({ error: `The agent isn't reachable (${detail}). The map, the pane and explanations still work.` }, { status: 503 });

export async function POST(req: Request) {
  const { userId, orgId } = await auth();
  if (!userId || !orgId) return Response.json({ error: "Sign in and choose an organization." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Body;
  const analysisId = typeof body.analysisId === "string" ? body.analysisId : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!analysisId || !message) return Response.json({ error: "Ask a question about an analysis." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data: a, error } = await supabase.from("analyses").select("id, status").eq("id", analysisId).maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!a) return Response.json({ error: "No such analysis." }, { status: 404 });
  if (a.status !== "complete") return Response.json({ error: "This analysis isn't complete yet." }, { status: 409 });

  const key = process.env.LANGSMITH_API_KEY;
  if (!key) return unreachable("LANGSMITH_API_KEY isn't set");
  const headers = { "content-type": "application/json", "x-api-key": key };

  // A conversation belongs to one analysis and one user; continuing someone
  // else's, or carrying one to another analysis, is refused.
  let threadId = typeof body.threadId === "string" ? body.threadId : null;
  try {
    if (threadId) {
      const res = await fetch(`${AGENT_URL}/threads/${encodeURIComponent(threadId)}`, { headers });
      const t = res.ok ? ((await res.json()) as { metadata?: { analysis_id?: string; user_id?: string } }) : null;
      if (t?.metadata?.analysis_id !== analysisId || t?.metadata?.user_id !== userId) threadId = null;
    }
    if (!threadId) {
      const res = await fetch(`${AGENT_URL}/threads`, {
        method: "POST",
        headers,
        body: JSON.stringify({ metadata: { analysis_id: analysisId, user_id: userId } }),
      });
      if (!res.ok) return unreachable(`${res.status} creating a conversation`);
      threadId = ((await res.json()) as { thread_id: string }).thread_id;
    }
  } catch (e) {
    return unreachable(e instanceof Error ? e.message : String(e));
  }

  const selected = typeof body.selected === "string" && body.selected ? body.selected : null;
  const content = selected ? `${message}\n\n(Selected on the map: \`${selected}\`)` : message;
  // The credential travels in the run's context, which the model never
  // sees; the analysis it names is never in the conversation.
  const token = mintAnalysisToken({ orgId, analysisId, userId });

  let upstream: Response;
  try {
    upstream = await fetch(`${AGENT_URL}/threads/${threadId}/runs/stream`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        assistant_id: ASSISTANT,
        input: { messages: [{ role: "user", content }] },
        context: { token },
        stream_mode: ["updates"],
      }),
      signal: req.signal,
    });
  } catch (e) {
    return unreachable(e instanceof Error ? e.message : String(e));
  }
  if (!upstream.ok || !upstream.body) return unreachable(`${upstream.status} starting the run`);

  const enc = new TextEncoder();
  const id = threadId;
  const reader = upstream.body.getReader();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: AskEvent) => controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
      send({ type: "thread", threadId: id });
      const dec = new TextDecoder();
      let buf = "";
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n\n")) !== -1) {
            const raw = buf.slice(0, i);
            buf = buf.slice(i + 2);
            const event = /^event: (.*)$/m.exec(raw)?.[1];
            const data = /^data: (.*)$/m.exec(raw)?.[1];
            if (!data) continue;
            if (event === "updates") for (const e of eventsFromUpdate(JSON.parse(data))) send(e);
            else if (event === "error") send({ type: "error", message: humanError(data) });
          }
        }
      } catch (e) {
        send({ type: "error", message: humanError(e instanceof Error ? e.message : String(e)) });
      }
      send({ type: "done" });
      controller.close();
    },
    cancel() {
      void reader.cancel();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
