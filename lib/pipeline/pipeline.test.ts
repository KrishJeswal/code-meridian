import assert from "node:assert/strict";
import { test } from "node:test";
import { coverageSummary, formatShare } from "../map/coverage";
import { parseRepoUrl } from "./repo-url";
import { STALE_AFTER_MS, isStale } from "./stale";

test("repository URLs reduce to one lower-case owner/name", () => {
  for (const input of [
    "https://github.com/Vercel/Next.js",
    "github.com/vercel/next.js.git",
    "http://www.github.com/vercel/next.js/tree/canary/packages",
    "vercel/next.js",
    "  https://github.com/vercel/next.js?tab=readme  ",
  ])
    assert.deepEqual(parseRepoUrl(input), { owner: "vercel", name: "next.js" }, input);
  for (const bad of ["", "https://gitlab.com/a/b", "github.com/onlyowner", "github.com/-bad/x", "a/.."])
    assert.ok("error" in parseRepoUrl(bad), bad);
});

test("coverage counts only imports into the repository and lost files", () => {
  const c = coverageSummary(
    [{ unresolvedReason: null }, { unresolvedReason: null }, { unresolvedReason: null }, { unresolvedReason: "alias-target-not-found" }],
    [{ skipReason: null }, { skipReason: "declaration-file" }],
  );
  assert.equal(c.share, 0.75);
  assert.equal(c.partial, true);
  assert.deepEqual(c.unresolvedByReason, [{ reason: "alias-target-not-found", count: 1 }]);
  assert.deepEqual(c.lostFiles, []);

  const full = coverageSummary([{ unresolvedReason: null }], [{ skipReason: "declaration-file" }]);
  assert.equal(full.partial, false);
  assert.equal(coverageSummary([], [{ skipReason: "syntax-error" }]).partial, true);
});

test("the figure rounds down, so a partial graph never reads 100%", () => {
  assert.equal(formatShare(0.9996), "99.9%");
  assert.equal(formatShare(0.95), "95.0%");
  assert.equal(formatShare(1), "100.0%");
});

test("an unfinished run is stale once its stage stops moving", () => {
  const t = Date.parse("2026-12-04T10:00:00Z");
  const at = (ms: number) => new Date(t - ms).toISOString();
  const created_at = at(60 * 60 * 1000);
  assert.equal(isStale({ status: "running", stage_at: at(STALE_AFTER_MS - 1), created_at }, t), false);
  assert.equal(isStale({ status: "running", stage_at: at(STALE_AFTER_MS + 1), created_at }, t), true);
  assert.equal(isStale({ status: "queued", stage_at: null, created_at }, t), true);
  assert.equal(isStale({ status: "failed", stage_at: at(STALE_AFTER_MS * 9), created_at }, t), false);
});
