import { PROJECT } from "./env";
import { Client } from "langsmith";
import { checkPaths } from "@/lib/ai/grounding";

// The invented-path check over real traffic: every recent explanation in
// LangSmith, re-scored against the exact paths it was shown (recorded in the
// run's output by the live evaluator).
//
//   pnpm eval:paths [--limit 100]
//   pnpm eval:paths --splice lib/payments/invoice-renderer.ts
//
// --splice takes the most recent real explanation, plants a made-up file in
// it, and shows the check catching it.

interface Explained {
  id: string;
  name: string;
  target: string;
  body: string;
  shown: string[];
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function recent(limit: number): Promise<{ usable: Explained[]; skipped: number }> {
  const client = new Client();
  const usable: Explained[] = [];
  let skipped = 0;
  for await (const run of client.listRuns({ projectName: PROJECT, isRoot: true, filter: 'in(name, ["explain-file", "explain-folder"])', limit })) {
    const out = run.outputs as { body?: unknown; shown?: unknown } | undefined;
    const inp = run.inputs as { path?: string; label?: string };
    if (typeof out?.body !== "string" || !Array.isArray(out.shown)) {
      // Errored, or from before the live evaluator recorded what was shown.
      skipped++;
      continue;
    }
    usable.push({ id: run.id, name: run.name, target: inp.path ?? inp.label ?? "?", body: out.body, shown: out.shown.map(String) });
  }
  return { usable, skipped };
}

void (async () => {
  const splice = arg("--splice");
  const { usable, skipped } = await recent(Number(arg("--limit") ?? 100));

  if (splice) {
    const base = usable[0];
    if (!base) throw new Error("No recorded explanation to splice into. Explain a file in the app first.");
    const before = checkPaths(base.body, base.shown);
    const planted = `${base.body}\n\nIt also passes its results to \`${splice}\`.`;
    const after = checkPaths(planted, base.shown);
    console.log(`spliced "${splice}" into the explanation of ${base.target} (run ${base.id})`);
    console.log(`  before: score ${before.score}, invented ${JSON.stringify(before.invented)}`);
    console.log(`  after:  score ${after.score}, invented ${JSON.stringify(after.invented)}`);
    console.log(after.invented.includes(splice.replace(/^\.\//, "")) ? "CAUGHT" : "MISSED");
    process.exitCode = after.invented.includes(splice.replace(/^\.\//, "")) ? 0 : 1;
    return;
  }

  let clean = 0;
  let mentioned = 0;
  const failures: { e: Explained; invented: string[] }[] = [];
  for (const e of usable) {
    const r = checkPaths(e.body, e.shown);
    mentioned += r.mentioned.length;
    if (r.score === 1) clean++;
    else failures.push({ e, invented: r.invented });
  }
  console.log(`invented-path check, project "${PROJECT}" (deterministic: set membership, no model)`);
  console.log(`  explanations checked   ${usable.length}${skipped ? `  (${skipped} skipped: errored, or recorded before the shown-path list was)` : ""}`);
  console.log(`  path mentions checked  ${mentioned}`);
  console.log(`  score                  ${usable.length ? ((100 * clean) / usable.length).toFixed(1) : "n/a"}% with nothing invented (${clean} of ${usable.length})`);
  for (const f of failures) {
    console.log(`\n  FAIL ${f.e.name} ${f.e.target}  run ${f.e.id}`);
    console.log(`    not shown to the model: ${f.invented.join(", ")}`);
    console.log(`    shown (${f.e.shown.length}): ${f.e.shown.slice(0, 12).join(", ")}${f.e.shown.length > 12 ? ", …" : ""}`);
  }
})().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
