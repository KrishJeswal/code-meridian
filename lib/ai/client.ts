import { Client } from "langsmith";
import { traceable } from "langsmith/traceable";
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

// Runs started in a request may still be batching when it ends.
export async function flushTraces(): Promise<void> {
  await langsmith()?.awaitPendingTraceBatches();
}

export function tracingStatus(): string {
  const t = tracingEnv();
  return t.enabled ? `Traced to LangSmith, project "${t.project}"` : `Tracing off: ${t.reason}. Calls still work, but leave no record.`;
}
