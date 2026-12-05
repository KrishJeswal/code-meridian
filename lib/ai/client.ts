import { Client } from "langsmith";
import { getCurrentRunTree, traceable } from "langsmith/traceable";
import { wrapOpenAI } from "langsmith/wrappers";
import OpenAI from "openai";
import { geminiApiKey, tracingEnv } from "@/lib/env";

// The only place an AI client is constructed (ESLint enforces it): anything
// built elsewhere would skip tracing.
//
// Gemini through its OpenAI-compatible endpoint, so the OpenAI SDK and
// LangSmith's wrapper record each call with its token usage.
const GEMINI_OPENAI_BASE = "https://generativelanguage.googleapis.com/v1beta/openai/";

// Pinned to an exact model version, never a moving alias. It is part of every
// cache key, so re-pinning invalidates only this model's cache.
export const MODEL = "gemini-3.5-flash-lite";

// The chat types the agent's loop is written against, re-exported so the
// SDK itself is still only imported here.
export type ChatMessageParam = OpenAI.Chat.Completions.ChatCompletionMessageParam;
export type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessage;
export type ChatTool = OpenAI.Chat.Completions.ChatCompletionTool;

let client: OpenAI | null = null;
let tracer: Client | null = null;

function langsmith(): Client | null {
  if (!tracingEnv().enabled) return null;
  tracer ??= new Client();
  return tracer;
}

export function ai(): OpenAI {
  if (client) return client;
  // The free tier answers 503 "high demand" and 429 in bursts; the SDK backs
  // off and retries those, a few more times than its default two.
  const raw = new OpenAI({ apiKey: geminiApiKey(), baseURL: GEMINI_OPENAI_BASE, maxRetries: 4 });
  const ls = langsmith();
  client = ls ? wrapOpenAI(raw, { client: ls }) : raw;
  return client;
}

// A traced unit of work. Cache reads go inside it, so a cache hit is a
// recorded run with no model call under it.
export function traced<A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  const ls = langsmith();
  if (!ls) return fn;
  return traceable(fn, { name, run_type: "chain", client: ls, metadata: { model: MODEL } }) as (...args: A) => Promise<R>;
}

let projectId: Promise<string> | null = null;

// Attaches a score to the run currently being traced: a live evaluator on
// real traffic. Without tracing there is no run to attach it to, and the
// score is only returned in the output.
export async function scoreCurrentRun(key: string, score: number, comment: string): Promise<void> {
  const ls = langsmith();
  const t = tracingEnv();
  const run = getCurrentRunTree(true);
  if (!ls || !t.enabled || !run) return;
  try {
    projectId ??= ls.readProject({ projectName: t.project }).then((p) => p.id);
    await ls.createFeedback({ runId: run.id, traceId: run.trace_id, sessionId: await projectId, key, score, comment });
  } catch (e) {
    // A failed score is reported, never allowed to fail the explanation.
    projectId = null;
    console.error(`LangSmith feedback "${key}" failed: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// Runs started in a request may still be batching when it ends.
export async function flushTraces(): Promise<void> {
  await langsmith()?.awaitPendingTraceBatches();
}

export function tracingStatus(): string {
  const t = tracingEnv();
  return t.enabled ? `Traced to LangSmith, project "${t.project}"` : `Tracing off: ${t.reason}. Calls still work, but leave no record.`;
}
