import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPaths } from "./grounding";

const SHOWN = ["lib/utils.ts", "app/(auth)/login/page.tsx", "components/ui/button.tsx", "app/[id]/page.tsx"];

test("paths that were shown pass, in prose, code spans, brackets and with trailing punctuation", () => {
  const text =
    "It wraps `lib/utils.ts`. It is used by app/(auth)/login/page.tsx, and by components/ui/button.tsx; also by app/[id]/page.tsx. See ./lib/utils.ts and `button.tsx`.";
  const r = checkPaths(text, SHOWN);
  assert.deepEqual(r.invented, []);
  assert.equal(r.score, 1);
  assert.deepEqual(r.mentioned, ["lib/utils.ts", "app/(auth)/login/page.tsx", "components/ui/button.tsx", "app/[id]/page.tsx", "button.tsx"]);
});

test("a made-up path or file name is caught", () => {
  const r = checkPaths("It also feeds lib/payments/invoice-renderer.ts and `helpers.ts`.", SHOWN);
  assert.deepEqual(r.invented, ["lib/payments/invoice-renderer.ts", "helpers.ts"]);
  assert.equal(r.score, 0);
});

test("packages, URLs, product names and method calls aren't paths", () => {
  const text =
    "It imports next/navigation and @supabase/supabase-js, links to https://nextjs.org/docs/app.tsx, runs on Node.js and Next.js, and calls res.json() and module.exports.";
  const r = checkPaths(text, SHOWN);
  assert.deepEqual(r.mentioned, []);
  assert.equal(r.score, 1);
});
