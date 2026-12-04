import assert from "node:assert/strict";
import { test } from "node:test";
import { coverageSummary } from "../map/coverage";
import { reach } from "../map/reach";
import type { MapEdge, MapFile } from "../map/view";
import { eventsFromUpdate, humanError, summariseResult } from "./relay";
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

test("the relay turns agent updates into call, result and answer events, in order", () => {
  const events = eventsFromUpdate({
    model_request: { messages: [{ type: "ai", content: "", tool_calls: [{ id: "c1", name: "search_files", args: { query: "auth" } }] }] },
  }).concat(
    eventsFromUpdate({ tools: { messages: [{ type: "tool", name: "search_files", tool_call_id: "c1", content: JSON.stringify({ total: 9, files: [] }) }] } }),
    eventsFromUpdate({ model_request: { messages: [{ type: "ai", content: [{ type: "text", text: "It's `lib/auth.ts`." }] }] } }),
  );
  assert.deepEqual(events, [
    { type: "call", id: "c1", name: "search_files", args: { query: "auth" } },
    { type: "result", id: "c1", name: "search_files", summary: "9 files" },
    { type: "answer", text: "It's `lib/auth.ts`." },
  ]);
  assert.equal(summariseResult("walk", JSON.stringify({ total: 12, levels: [{}, {}] })), "12 files within 2 steps");
  assert.match(humanError('429 [{"error":{"status":"RESOURCE_EXHAUSTED"}}]'), /15 requests a minute/);
});
