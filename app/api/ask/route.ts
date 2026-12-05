import { auth } from "@clerk/nextjs/server";
import { after } from "next/server";
import { geminiComplete, runAgent, type PastTurn } from "@/lib/agent/agent";
import { loadForAgent } from "@/lib/agent/load";
import { humanError, type AskEvent } from "@/lib/agent/relay";
import { mintAnalysisToken } from "@/lib/agent/token";
import { runTool } from "@/lib/agent/tools";
import { flushTraces, traced } from "@/lib/ai/client";
import { createServerSupabase } from "@/lib/supabase/server";

// The agent, answering one question inside this request. It proves the asker
// can read the analysis (the analyses policy decides), mints a credential for
// that one analysis, and reads everything through it; then streams each
// lookup and the answer back as lines of JSON.

// Recent turns only: enough to resolve "that", not a transcript.
const HISTORY_TURNS = 6;
const MAX_TEXT = 4000;

interface Body {
  analysisId?: unknown;
  message?: unknown;
  selected?: unknown;
  history?: unknown;
}

function historyOf(raw: unknown): PastTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((t): t is { question: string; answer: string } => typeof t?.question === "string" && typeof t?.answer === "string")
    .slice(-HISTORY_TURNS)
    .map((t) => ({ question: t.question.slice(0, MAX_TEXT), answer: t.answer.slice(0, MAX_TEXT) }));
}

export async function POST(req: Request) {
  const { userId, orgId } = await auth();
  if (!userId || !orgId) return Response.json({ error: "Sign in and choose an organization." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Body;
  const analysisId = typeof body.analysisId === "string" ? body.analysisId : "";
  const message = typeof body.message === "string" ? body.message.trim().slice(0, MAX_TEXT) : "";
  if (!analysisId || !message) return Response.json({ error: "Ask a question about an analysis." }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data: a, error } = await supabase.from("analyses").select("id, status").eq("id", analysisId).maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!a) return Response.json({ error: "No such analysis." }, { status: 404 });
  if (a.status !== "complete") return Response.json({ error: "This analysis isn't complete yet." }, { status: 409 });

  const token = mintAnalysisToken({ orgId, analysisId, userId });
  const selected = typeof body.selected === "string" && body.selected ? body.selected : null;
  const history = historyOf(body.history);
  after(flushTraces);

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: AskEvent) => controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
      // One trace per question, with each model call recorded inside it.
      const ask = traced("ask", async (input: { question: string; selected: string | null; turns: number }) => {
        const data = await loadForAgent(token, analysisId);
        const answer: string[] = [];
        await runAgent({
          complete: geminiComplete(req.signal),
          lookup: (name, args) => runTool(data, name, args),
          history,
          question: input.question,
          selected: input.selected,
          emit: (e) => {
            if (e.type === "answer") answer.push(e.text);
            send(e);
          },
        });
        return { answer: answer.join("\n") };
      });
      try {
        await ask({ question: message, selected, turns: history.length });
      } catch (e) {
        send({ type: "error", message: humanError(e instanceof Error ? e.message : String(e)) });
      }
      send({ type: "done" });
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
