import assert from "node:assert/strict";
import { test } from "node:test";
import { cacheKey, parseLabels } from "./prompts";

test("the model may only give non-structural roles, and only for files it was asked about", () => {
  const asked = new Set(["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts"]);
  const json = JSON.stringify({
    labels: [
      { path: "src/a.ts", role: "service" },
      { path: "src/b.ts", role: "route" },
      { path: "src/c.ts", role: "unsure" },
      { path: "src/d.ts", role: "controller" },
      { path: "src/z.ts", role: "util" },
    ],
  });
  assert.deepEqual([...parseLabels(json, asked)], [["src/a.ts", "service"]]);
  assert.deepEqual([...parseLabels("```json\n" + json + "\n```", asked)], [["src/a.ts", "service"]]);
  assert.equal(parseLabels("not json", asked).size, 0);
});

test("the cache key changes with the model, the kind and the facts, and only those", () => {
  const facts = { path: "a.ts", sha256: "x" };
  const k = cacheKey("file", "m1", facts);
  assert.equal(k, cacheKey("file", "m1", { path: "a.ts", sha256: "x" }));
  assert.notEqual(k, cacheKey("file", "m2", facts));
  assert.notEqual(k, cacheKey("folder", "m1", facts));
  assert.notEqual(k, cacheKey("file", "m1", { ...facts, sha256: "y" }));
});
