import type { SupabaseClient } from "@supabase/supabase-js";
import { rawFile } from "@/lib/pipeline/github";
import { sha256, staleness, type Staleness } from "@/lib/pipeline/staleness";
import type { Database } from "@/lib/supabase/database.types";
import { readCache, writeCache } from "./cache";
import { MODEL, ai, scoreCurrentRun, traced } from "./client";
import { checkPaths } from "./grounding";
import { fileFacts, folderFacts, loadAnalysisFacts } from "./facts";
import { cacheKey, fileMessages, folderMessages } from "./prompts";

type Db = SupabaseClient<Database>;

export interface Explained {
  body: string;
  cached: boolean;
  // Path-shaped tokens in the answer that weren't among the paths shown.
  invented: string[];
  model: string;
  stale: Staleness;
}

async function complete(messages: { role: "system" | "user"; content: string }[]): Promise<string> {
  const res = await ai().chat.completions.create({ model: MODEL, messages, temperature: 0.2 });
  const body = res.choices[0]?.message?.content?.trim();
  if (!body) throw new Error("The model returned an empty answer.");
  return body;
}

// The live invented-path evaluator: every answer, fresh or cached, is checked
// against the exact paths the model was shown, and the score is recorded on
// its run. `shown` is kept in the output so the check can be re-run later.
async function grounded(body: string, shown: string[]) {
  const check = checkPaths(body, shown);
  await scoreCurrentRun("invented_paths", check.score, check.invented.length ? `Not shown to the model: ${check.invented.join(", ")}` : `${check.mentioned.length} paths, all shown`);
  return { invented: check.invented, shown };
}

// The whole explanation, cache read included, is one traced run. A cache
// hit records a run with no model call under it.
export async function explainFile(db: Db, orgId: string, analysisId: string, path: string): Promise<Explained> {
  const run = traced("explain-file", async (input: { analysisId: string; path: string }) => {
    const facts = await loadAnalysisFacts(db, input.analysisId);
    const f = fileFacts(facts, input.path);
    const ref = { owner: facts.owner, name: facts.name };
    // Asked of GitHub alongside the cache read rather than after it.
    const stale = staleness(ref, f.commit, { path: f.path, sha256: f.sha256 });
    const key = cacheKey("file", MODEL, f);
    const shown = [f.path, ...f.imports.map((n) => n.path), ...f.importedBy.map((n) => n.path)];
    const hit = (await readCache(db, [key])).get(key);
    if (hit !== undefined) return { body: hit, cached: true, stale: await stale, ...(await grounded(hit, shown)) };

    // The text sent is the text analysed: fetched at the analysed commit and
    // checked against the hash stored then.
    const bytes = await rawFile(ref, f.commit, f.path);
    if (!bytes) throw new Error(`${f.path} isn't on GitHub at ${f.commit.slice(0, 7)} any more.`);
    if (sha256(bytes) !== f.sha256) throw new Error(`${f.path} at ${f.commit.slice(0, 7)} doesn't match what was analysed.`);
    const body = await complete(fileMessages(f, bytes.toString("utf8")));
    await writeCache(db, [{ orgId, hash: key, model: MODEL, body }]);
    return { body, cached: false, stale: await stale, ...(await grounded(body, shown)) };
  });
  const r = await run({ analysisId, path });
  return { body: r.body, cached: r.cached, invented: r.invented, stale: r.stale, model: MODEL };
}

export async function explainFolder(db: Db, orgId: string, analysisId: string, label: string, paths: string[]): Promise<Explained> {
  const run = traced("explain-folder", async (input: { analysisId: string; label: string; paths: string[] }) => {
    const facts = await loadAnalysisFacts(db, input.analysisId);
    const f = folderFacts(facts, input.label, input.paths);
    const stale = staleness({ owner: facts.owner, name: facts.name }, f.commit, null);
    const key = cacheKey("folder", MODEL, f);
    const shown = [...new Set([...f.members.map((m) => m.path), ...f.inbound.flat(), ...f.outbound.flat()])];
    const hit = (await readCache(db, [key])).get(key);
    if (hit !== undefined) return { body: hit, cached: true, stale: await stale, ...(await grounded(hit, shown)) };
    const body = await complete(folderMessages(f));
    await writeCache(db, [{ orgId, hash: key, model: MODEL, body }]);
    return { body, cached: false, stale: await stale, ...(await grounded(body, shown)) };
  });
  const r = await run({ analysisId, label, paths });
  return { body: r.body, cached: r.cached, invented: r.invented, stale: r.stale, model: MODEL };
}
