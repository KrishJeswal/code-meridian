import assert from "node:assert/strict";
import { test } from "node:test";
import { coverageSummary } from "../map/coverage";
import { reach } from "../map/reach";
import type { MapEdge, MapFile } from "../map/view";
import { MAX_LOOKUPS, runAgent, type Complete } from "./agent";
import { humanError, summariseResult, type AskEvent } from "./relay";
import { runTool, type AnalysisData } from "./tools";

const f = (path: string, role: string | null = null): MapFile => ({
  path,
  module: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : ".",
  fanIn: 0,
  fanOut: 0,
  role,
  reachedByFramework: false,
  lines: 10,
  parsed: true,
  skipReason: null,
});
const e = (source: string, target: string): MapEdge => ({ source, target, typeOnly: false });

const DATA: AnalysisData = {
  repo: "acme/app",
  commit: "abcdef1234",
  adapter: "nextjs",
  files: [f("lib/auth.ts", "service"), f("lib/db.ts"), f("app/page.tsx", "page"), f("app/api/me/route.ts", "route")],
  edges: [e("lib/auth.ts", "lib/db.ts"), e("app/page.tsx", "lib/auth.ts"), e("app/api/me/route.ts", "lib/auth.ts")],
  routes: [{ file: "app/page.tsx", method: "GET", path: "/", line: 1 }],
  routeGaps: [],
  coverage: coverageSummary([], []),
};

test("tools answer from the graph and report unknown paths instead of guessing", () => {
  const n = runTool(DATA, "neighbours", { path: "lib/auth.ts" }) as { imports: { path: string }[]; importedBy: { path: string }[] };
  assert.deepEqual(n.imports.map((x) => x.path), ["lib/db.ts"]);
  assert.deepEqual(n.importedBy.map((x) => x.path), ["app/api/me/route.ts", "app/page.tsx"]);

  const missing = runTool(DATA, "neighbours", { path: "lib/authentication.ts" }) as { error?: string };
  assert.match(String(missing.error), /No file at exactly/);

  const s = runTool(DATA, "search_files", { query: "AUTH" }) as { total: number };
  assert.equal(s.total, 1);

  const byRole = runTool(DATA, "files_by_role", { role: "controller" }) as { error?: string; rolesInThisAnalysis?: string[] };
  assert.deepEqual(byRole.rolesInThisAnalysis, ["page", "route", "service"]);
});

test("the walk tool is the canvas's walk, with depth clamped to 1-4", () => {
  const w = runTool(DATA, "walk", { path: "lib/db.ts", direction: "dependents", depth: 9 }) as { depth: number; levels: { files: string[] }[] };
  assert.equal(w.depth, 4);
  assert.deepEqual(w.levels.map((l) => l.files), reach(DATA.edges, "lib/db.ts", "dependents", 4).levels);
});

// A scripted model: each call returns the next message, and records what it
// was asked to do.
function scripted(...replies: { content?: string; calls?: { name: string; args: Record<string, unknown> }[] }[]) {
  const choices: string[] = [];
  let n = 0;
  const complete: Complete = async ({ toolChoice }) => {
    choices.push(toolChoice);
    const r = replies[Math.min(n, replies.length - 1)];
    n++;
    return {
      role: "assistant",
      refusal: null,
      content: r.content ?? null,
      tool_calls: r.calls?.map((c, i) => ({ id: `c${n}-${i}`, type: "function" as const, function: { name: c.name, arguments: JSON.stringify(c.args) } })),
    };
  };
  return { complete, choices };
}

async function ask(complete: Complete, question = "Where is auth?") {
  const events: AskEvent[] = [];
  await runAgent({ complete, lookup: (name, args) => runTool(DATA, name, args), history: [], question, selected: null, emit: (e) => events.push(e) });
  return events;
}

test("the agent streams each lookup, then the answer, in order", async () => {
  const m = scripted({ calls: [{ name: "search_files", args: { query: "db" } }] }, { content: "It's `lib/db.ts`." });
  const events = await ask(m.complete);
  assert.deepEqual(
    events.map((e) => e.type),
    ["call", "result", "answer"],
  );
  assert.equal(summariseResult("walk", JSON.stringify({ total: 12, levels: [{}, {}] })), "12 files within 2 steps");
  assert.match(humanError('429 [{"error":{"status":"RESOURCE_EXHAUSTED"}}]'), /15 requests a minute/);
});

test("the model must look something up before it may answer", async () => {
  const m = scripted({ calls: [{ name: "summary", args: {} }] }, { content: "Done." });
  await ask(m.complete);
  assert.deepEqual(m.choices, ["required", "auto"]);
  await assert.rejects(ask(scripted({ content: "From memory." }).complete), /without looking anything up/);
});

test("an unknown lookup is reported to the model, never run", async () => {
  const m = scripted({ calls: [{ name: "read_file", args: { path: "lib/db.ts" } }] }, { content: "ok" });
  const events = await ask(m.complete);
  const result = events.find((e) => e.type === "result");
  assert.ok(result && result.type === "result" && /no lookup called/.test(result.summary));
});

test("a run that keeps looking things up stops and says so", async () => {
  const m = scripted({ calls: [{ name: "summary", args: {} }, { name: "summary", args: {} }, { name: "summary", args: {} }] });
  const events = await ask(m.complete);
  assert.equal(events.filter((e) => e.type === "call").length, MAX_LOOKUPS);
  const last = events.at(-1);
  assert.ok(last?.type === "error" && /more than 12 lookups/.test(last.message));
});
