import { createMiddleware } from "langchain";
import { defineDeepAgent } from "managed-deepagents";
import { z } from "zod";
import { TOOLS } from "./tools";

const OURS = new Set<string>(TOOLS.map((t) => t.name));

// Two rules, enforced here rather than asked for in the prompt:
// - The model is only ever shown the six lookups. The harness adds its own
//   to-do, filesystem and sub-agent tools; the phase rules them out, and each
//   one lengthens every model call.
// - Every answer rests on at least one lookup. Until a lookup has been made
//   since the user's last message, the model must call one. An answer with
//   nothing looked up behind it, even a refusal, is the failure this product
//   exists to prevent.
const lookupsOnly = createMiddleware({
  name: "LookupsOnly",
  wrapModelCall: (request, handler) => {
    const tools = (request.tools ?? []).filter((t) => "name" in t && OURS.has(String(t.name)));
    const types = request.messages.map((m) => m.getType());
    const lastHuman = types.lastIndexOf("human");
    const lookedUp = types.slice(lastHuman + 1).includes("tool");
    return handler({ ...request, tools, ...(lookedUp ? {} : { toolChoice: "required" as const }) });
  },
});

export const agent = defineDeepAgent({
  name: "agent",
  // Pinned exactly, like the app's own client (lib/ai/client.ts).
  model: "google:gemini-3.5-flash-lite",
  tools: TOOLS,
  middleware: [lookupsOnly],
  contextSchema: z.object({ token: z.string().optional() }),
});
