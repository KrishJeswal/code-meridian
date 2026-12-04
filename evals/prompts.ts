import { PROJECT } from "./env";
import { Client } from "langsmith";
import { evaluate } from "langsmith/evaluation";
import { MODEL, ai, flushTraces } from "@/lib/ai/client";
import { fileFacts } from "@/lib/ai/facts";
import { checkPaths } from "@/lib/ai/grounding";
import { PROMPT_VERSION, fileMessages, type FileFacts } from "@/lib/ai/prompts";
import { rawFile } from "@/lib/pipeline/github";
import { sha256 } from "@/lib/pipeline/staleness";
import { byShaOrder, completeAnalyses, ensureDataset } from "./data";
import { paced } from "./pace";
import { VERSION as V0, explainV0 } from "./prompts/explain-v0";

// Two explanation prompts, the same files, scored side by side as two
// LangSmith experiments on one dataset, each repeated so the spread is known.
//
// Three scores are exact (code): invented paths, forbidden formatting, length.
// One is not: "specificity", graded 1-5 by a model, because "is this specific
// enough to be useful" has no exact answer. The judge is the same pinned
// Flash-Lite that wrote the answers (the only free option), so it may prefer
// its own style: read that number as an opinion with a known bias, not a
// measurement.
//
//   pnpm eval:prompts

// Three files from each of four analysed repositories, three frameworks:
// 12 files, as agreed, to stay inside the free tier's daily quota.
const REPOS = ["shadcn-ui/taxonomy", "krishjeswal/code-meridian", "hagopj13/node-express-boilerplate", "lujakob/nestjs-realworld-example-app"];
const PER_REPO = 3;
const MAX_LINES = 400;
const REPETITIONS = 3;

interface Input {
  facts: FileFacts;
  text: string;
}

async function examples() {
  const out: { inputs: Record<string, unknown>; outputs: Record<string, unknown>; metadata: Record<string, unknown> }[] = [];
  for (const { facts, repo } of await completeAnalyses()) {
    if (!REPOS.includes(repo)) continue;
    const candidates = byShaOrder(
      [...facts.files.values()].flatMap((f) => {
        if (!f.sha256 || (f.lines ?? 0) > MAX_LINES || !/\.[cm]?[jt]sx?$/.test(f.path)) return [];
        const degree = facts.edges.filter(([s, t]) => s === f.path || t === f.path).length;
        return degree >= 2 ? [{ path: f.path, sha256: f.sha256 }] : [];
      }),
    );
    let taken = 0;
    for (const c of candidates) {
      if (taken === PER_REPO) break;
      const bytes = await rawFile({ owner: facts.owner, name: facts.name }, facts.commit, c.path);
      if (!bytes || sha256(bytes) !== c.sha256) continue;
      out.push({ inputs: { facts: fileFacts(facts, c.path), text: bytes.toString("utf8") }, outputs: {}, metadata: { repo } });
      taken++;
    }
  }
  return out;
}

const shownOf = (f: FileFacts) => [f.path, ...f.imports.map((n) => n.path), ...f.importedBy.map((n) => n.path)];
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const FORBIDDEN = [/^\s{0,3}#{1,6}\s/m, /```/, /\[[^\]]+\]\([^)]+\)/, /^\s*\|.*\|\s*$/m, /(^|[^*\w])\*[^*\s][^*]*\*(?!\*)/];

const invented = ({ inputs, outputs }: { inputs: Record<string, unknown>; outputs: Record<string, unknown> }) => {
  const r = checkPaths(String(outputs.body), shownOf((inputs as unknown as Input).facts));
  return { key: "no_invented_paths", score: r.score, comment: r.invented.join(", ") || "none" };
};
const format = ({ outputs }: { outputs: Record<string, unknown> }) => {
  const hits = FORBIDDEN.filter((re) => re.test(String(outputs.body))).length;
  return { key: "format_obeyed", score: hits === 0 ? 1 : 0, comment: `${hits} forbidden constructs` };
};
const length = ({ outputs }: { outputs: Record<string, unknown> }) => {
  const n = words(String(outputs.body));
  return { key: "length_in_range", score: n >= 120 && n <= 220 ? 1 : 0, comment: `${n} words` };
};

const RUBRIC = `You grade explanations of one source file, written for a developer exploring an unfamiliar codebase. Score SPECIFICITY from 1 to 5:
5 = says concretely what this file does and how it relates to the named neighbouring files; nearly every sentence is about this file.
4 = specific, with a little generic padding.
3 = partly specific; noticeable filler that could describe many files.
2 = mostly generic.
1 = could describe almost any file.
Do not reward length or style. Judge only from the file and neighbours shown. Answer with JSON: {"score": <1-5>, "reason": "<one sentence>"}.`;

const specificity = async ({ inputs, outputs }: { inputs: Record<string, unknown>; outputs: Record<string, unknown> }) => {
  const { facts, text } = inputs as unknown as Input;
  const res = await paced(() => ai().chat.completions.create({
    model: MODEL,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: RUBRIC },
      {
        role: "user",
        content: `File: ${facts.path}\nImports: ${facts.imports.map((n) => n.path).join(", ") || "none"}\nImported by: ${facts.importedBy.map((n) => n.path).join(", ") || "none"}\n\nFile text (first 4000 characters):\n${text.slice(0, 4000)}\n\nExplanation to grade:\n${String(outputs.body)}`,
      },
    ],
  }));
  let score = 0;
  let reason = "unparseable judge answer";
  try {
    const j = JSON.parse(res.choices[0]?.message?.content ?? "") as { score?: unknown; reason?: unknown };
    if (typeof j.score === "number" && j.score >= 1 && j.score <= 5) score = Math.round(j.score);
    if (typeof j.reason === "string") reason = j.reason;
  } catch {
    // An unparseable grade scores 0 and says so.
  }
  return { key: "specificity_judged", score, comment: `model-judged: ${reason}` };
};

type Results = Awaited<ReturnType<typeof evaluate>>;

// Mean per score, and the spread of that mean across repetitions.
function summarise(r: Results) {
  const occurrence = new Map<string, number>();
  const perRep = new Map<string, number[][]>();
  for (const row of r.results) {
    const rep = occurrence.get(row.example.id) ?? 0;
    occurrence.set(row.example.id, rep + 1);
    for (const e of row.evaluationResults.results) {
      if (typeof e.score !== "number") continue;
      const reps = perRep.get(e.key) ?? [];
      (reps[rep] ??= []).push(e.score);
      perRep.set(e.key, reps);
    }
  }
  const out = new Map<string, { mean: number; sd: number }>();
  for (const [key, reps] of perRep) {
    const means = reps.map((xs) => xs.reduce((a, b) => a + b, 0) / xs.length);
    const mean = means.reduce((a, b) => a + b, 0) / means.length;
    const sd = Math.sqrt(means.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, means.length - 1));
    out.set(key, { mean, sd });
  }
  return out;
}

void (async () => {
  const client = new Client();
  const data = await examples();
  const dataset = await ensureDataset(client, "code-meridian-explain", "Files with their neighbours and text at the analysed commit, for comparing explanation prompts.", data);

  const evaluators = [invented, format, length, specificity];
  const runs: { label: string; results: Results }[] = [];
  for (const [label, build] of [
    [`v${PROMPT_VERSION} (shipped)`, (i: Input) => fileMessages(i.facts, i.text)],
    [V0, (i: Input) => explainV0(i.facts, i.text)],
  ] as const) {
    const results = await evaluate(
      async (inputs: Record<string, unknown>) => {
        const res = await paced(() => ai().chat.completions.create({ model: MODEL, temperature: 0.2, messages: build(inputs as unknown as Input) }));
        return { body: res.choices[0]?.message?.content?.trim() ?? "" };
      },
      {
        data: dataset,
        evaluators,
        experimentPrefix: label.startsWith("v0") ? "explain-v0" : `explain-v${PROMPT_VERSION}`,
        numRepetitions: REPETITIONS,
        maxConcurrency: 1,
        metadata: { model: MODEL, prompt: label },
        client,
      },
    );
    runs.push({ label, results });
  }
  await flushTraces();

  const [a, b] = runs.map((r) => ({ ...r, s: summarise(r.results) }));
  console.log(`explanation prompts, ${MODEL}, dataset "${dataset}" (${data.length} files x ${REPETITIONS} repetitions), project "${PROJECT}"`);
  console.log(`  A = ${a.label}   experiment ${a.results.experimentName}`);
  console.log(`  B = ${b.label}   experiment ${b.results.experimentName}\n`);
  console.log(`  ${"score".padEnd(22)}${"A mean ± sd".padEnd(18)}${"B mean ± sd".padEnd(18)}A − B`);
  for (const key of ["no_invented_paths", "format_obeyed", "length_in_range", "specificity_judged"]) {
    const x = a.s.get(key);
    const y = b.s.get(key);
    if (!x || !y) continue;
    const f = (v: { mean: number; sd: number }) => `${v.mean.toFixed(2)} ± ${v.sd.toFixed(2)}`.padEnd(18);
    console.log(`  ${(key + (key === "specificity_judged" ? " *" : "")).padEnd(22)}${f(x)}${f(y)}${(x.mean - y.mean >= 0 ? "+" : "") + (x.mean - y.mean).toFixed(2)}`);
  }
  console.log(`\n  * judged by ${MODEL} on a 1–5 rubric: an opinion from the same model family that wrote both answers, not an exact score.`);
  console.log(`  The other three are exact. "± sd" is the spread of the mean across the ${REPETITIONS} repetitions.`);
  console.log(`  Side by side in LangSmith: Datasets → ${dataset} → Experiments → select both → Compare.`);
})().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
