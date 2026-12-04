import assert from "node:assert/strict";
import { test } from "node:test";
import { renderExplanation, visibleText } from "./render";

const PATHS = new Set(["lib/utils.ts", "components/ui/button.tsx", "app/(auth)/login/page.tsx"]);

test("the three permitted formats render; nothing else leaves a marker", () => {
  const text = [
    "## Overview",
    "This file wraps `cn()` and is **imported by everything** in *the* UI.",
    "",
    "- It re-exports from `lib/utils.ts`.",
    "* Used by components/ui/button.tsx, and app/(auth)/login/page.tsx.",
    "",
    "```ts",
    "const x = 1;",
    "```",
    "Stray ` backtick and __underscored__ text.",
  ].join("\n");
  const blocks = renderExplanation(text, PATHS);
  const visible = visibleText(blocks);
  assert.ok(!/[`#]/.test(visible), visible);
  assert.ok(!/\*/.test(visible), visible);
  assert.equal(blocks[0].kind, "paragraph");
  assert.equal(blocks[1].kind, "list");
  const list = blocks[1];
  if (list.kind !== "list") throw new Error("expected a list");
  assert.equal(list.items.length, 2);
  assert.deepEqual(list.items[0].find((i) => i.kind === "path"), { kind: "path", path: "lib/utils.ts" });
  const paths = list.items[1].filter((i) => i.kind === "path").map((i) => (i.kind === "path" ? i.path : ""));
  assert.deepEqual(paths, ["components/ui/button.tsx", "app/(auth)/login/page.tsx"]);
  const first = blocks[0];
  if (first.kind !== "paragraph") throw new Error("expected a paragraph");
  assert.ok(first.inlines.some((i) => i.kind === "code" && i.text === "cn()"));
  assert.ok(first.inlines.some((i) => i.kind === "bold"));
});

test("a path that doesn't exist is never a link", () => {
  const blocks = renderExplanation("See lib/missing.ts and `lib/also-missing.ts`.", PATHS);
  const flat = JSON.stringify(blocks);
  assert.ok(!flat.includes('"kind":"path"'), flat);
});
