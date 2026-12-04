import { PROJECT } from "./env";
import { Client } from "langsmith";
import { evaluate } from "langsmith/evaluation";
import { MODEL, ai, flushTraces } from "@/lib/ai/client";
import { CLASSIFY_SCHEMA, MODEL_ROLES, classifyMessages, parseLabels, type ClassifyItem } from "@/lib/ai/prompts";
import { byShaOrder, completeAnalyses, ensureDataset } from "./data";
import { mask } from "./mask";
import { paced } from "./pace";

// Role accuracy on a held-out set with real ground truth: files a convention
// already labelled. In normal operation these never reach the model.
//
// Only roles the classifier is allowed to return are in the set; scoring it
// on roles it may not give measures nothing. Two runs over the same set:
//   production  exactly the inputs the classifier gets in the pipeline;
//   masked      the filename stem and any folder named after a role hidden,
//               because those spell the answer (users.service.ts,
//               src/models/user.model.js). The gap is how much of the
//               production score was reading the name.
//
//   pnpm eval:roles

const PER_ROLE = 10;
const ALLOWED = new Set<string>(MODEL_ROLES);
interface Row {
  framework: string;
  item: ClassifyItem;
  masked: ClassifyItem;
  role: string;
  repo: string;
}

async function rows(): Promise<Row[]> {
  const all: Row[] = [];
  for (const { facts, repo } of await completeAnalyses()) {
    for (const f of facts.files.values()) {
      if (!f.role || !f.sha256 || f.roleSource !== "convention" || !ALLOWED.has(f.role)) continue;
      const imports = facts.edges.filter(([s]) => s === f.path).map(([, t]) => t);
      const importedBy = facts.edges.filter(([, t]) => t === f.path).map(([s]) => s);
      const item = { path: f.path, sha256: f.sha256, exports: f.exports, imports, importedBy };
      all.push({ framework: facts.framework, item, masked: { ...item, path: mask(f.path) }, role: f.role, repo });
    }
  }
  // Up to PER_ROLE per role, picked by content hash: stable, and not
  // dominated by whichever role a big repository has most of.
  const out: Row[] = [];
  for (const role of MODEL_ROLES) out.push(...byShaOrder(all.filter((r) => r.role === role).map((r) => ({ ...r, sha256: r.item.sha256 }))).slice(0, PER_ROLE));
  return out;
}

async function classifyOne(framework: string, item: ClassifyItem): Promise<string> {
  const res = await paced(() =>
    ai().chat.completions.create({
      model: MODEL,
      temperature: 0,
      messages: classifyMessages(framework, [item]),
      response_format: { type: "json_schema", json_schema: { name: "labels", schema: CLASSIFY_SCHEMA } },
    }),
  );
  return parseLabels(res.choices[0]?.message?.content ?? "", new Set([item.path])).get(item.path) ?? "unsure";
}

void (async () => {
  const client = new Client();
  const data = await rows();
  if (data.length < 30) throw new Error(`Only ${data.length} files carry an allowed convention role; the check needs at least 30.`);
  const dataset = await ensureDataset(
    client,
    "code-meridian-roles",
    "Files whose role a convention assigned, limited to roles the classifier may return. Ground truth is the convention's role.",
    data.map((r) => ({ inputs: { framework: r.framework, item: r.item, masked: r.masked }, outputs: { role: r.role }, metadata: { repo: r.repo } })),
  );

  const exact = ({ outputs, referenceOutputs }: { outputs?: Record<string, unknown>; referenceOutputs?: Record<string, unknown> }) => ({
    key: "role_correct",
    score: outputs?.role === referenceOutputs?.role ? 1 : 0,
    comment: `said ${String(outputs?.role)}, convention says ${String(referenceOutputs?.role)}`,
  });

  const results: Record<string, { correct: number; total: number; errored: number; byRole: Map<string, [number, number]>; experiment: string }> = {};
  for (const variant of ["production", "masked"] as const) {
    const run = await evaluate(
      async (inputs: Record<string, unknown>) => ({
        role: await classifyOne(String(inputs.framework), inputs[variant === "production" ? "item" : "masked"] as ClassifyItem),
      }),
      { data: dataset, evaluators: [exact], experimentPrefix: `roles-${variant}`, maxConcurrency: 1, metadata: { model: MODEL, variant }, client },
    );
    const byRole = new Map<string, [number, number]>();
    let correct = 0;
    let errored = 0;
    for (const row of run.results) {
      // A call that failed (free-tier 503/429 after retries) answered
      // nothing: it's left out of the score and counted, never scored wrong.
      if (row.run.error || typeof row.run.outputs?.role !== "string") {
        errored++;
        continue;
      }
      const truth = String(row.example.outputs?.role);
      const ok = row.evaluationResults.results.find((r) => r.key === "role_correct")?.score === 1;
      const [c, t] = byRole.get(truth) ?? [0, 0];
      byRole.set(truth, [c + (ok ? 1 : 0), t + 1]);
      if (ok) correct++;
    }
    results[variant] = { correct, total: run.results.length - errored, errored, byRole, experiment: run.experimentName };
  }
  await flushTraces();

  const pct = (c: number, t: number) => `${((100 * c) / t).toFixed(1)}%`;
  console.log(`role accuracy, ${MODEL}, dataset "${dataset}" (${data.length} files, project "${PROJECT}")`);
  for (const [variant, r] of Object.entries(results)) {
    console.log(`\n  ${variant.padEnd(10)} ${pct(r.correct, r.total)} (${r.correct}/${r.total})${r.errored ? `  [${r.errored} calls failed, left out]` : ""}   experiment ${r.experiment}`);
    for (const [role, [c, t]] of r.byRole) console.log(`    ${role.padEnd(10)} ${pct(c, t).padStart(6)}  (${c}/${t})`);
  }
  const p = results.production;
  const m = results.masked;
  console.log(`\n  gap: ${(100 * (p.correct / p.total - m.correct / m.total)).toFixed(1)} points of the production score came from the file and folder names`);
})().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
