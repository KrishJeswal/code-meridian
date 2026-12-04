import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readCache, writeCache } from "./cache";
import { MODEL, ai, flushTraces, traced } from "./client";
import { CLASSIFY_SCHEMA, asModelRole, cacheKey, classifyMessages, parseLabels, type ClassifyItem, type ModelRole } from "./prompts";

type Db = SupabaseClient<Database>;

// A stated limit, not an architecture: past it, files stay unidentified and
// are counted as such.
export const CLASSIFY_CAP = 400;
const BATCH = 50;
const UNSURE = "unsure";

function briefError(e: unknown): string {
  const status = typeof e === "object" && e !== null && "status" in e ? `${String(e.status)} ` : "";
  const msg = e instanceof Error ? e.message : String(e);
  const inner = /"message":\s*"([^"]+)"/.exec(msg)?.[1] ?? msg;
  return `${status}${inner}`.slice(0, 160);
}

export interface Classified {
  labels: Map<string, ModelRole>;
  note: string;
}

// Labels files no adapter identified, from path, exports and neighbour paths
// only. Runs in the pipeline with the secret-key client, so it filters the
// cache by organization itself.
export async function classify(db: Db, orgId: string, framework: string, items: ClassifyItem[]): Promise<Classified> {
  const labels = new Map<string, ModelRole>();
  const take = items.slice(0, CLASSIFY_CAP);
  let unsure = 0;
  const failures: string[] = [];

  const batch = traced("classify-batch", async (input: { items: ClassifyItem[] }) => {
    const keys = new Map(input.items.map((i) => [i.path, cacheKey("role", MODEL, { framework, ...i })]));
    const cached = await readCache(db, [...keys.values()], orgId);
    const out = new Map<string, string>();
    const misses: ClassifyItem[] = [];
    for (const i of input.items) {
      const hit = cached.get(keys.get(i.path) ?? "");
      if (hit !== undefined) out.set(i.path, hit);
      else misses.push(i);
    }
    if (misses.length > 0) {
      const res = await ai().chat.completions.create({
        model: MODEL,
        temperature: 0,
        messages: classifyMessages(framework, misses),
        response_format: { type: "json_schema", json_schema: { name: "labels", schema: CLASSIFY_SCHEMA } },
      });
      const got = parseLabels(res.choices[0]?.message?.content ?? "", new Set(misses.map((m) => m.path)));
      // "unsure" is cached too, so a re-run doesn't ask again.
      const answered = misses.map((m) => ({ path: m.path, body: got.get(m.path) ?? UNSURE }));
      await writeCache(db, answered.map((a) => ({ orgId, hash: keys.get(a.path) ?? "", model: MODEL, body: a.body })));
      for (const a of answered) out.set(a.path, a.body);
    }
    return Object.fromEntries(out);
  });

  for (let i = 0; i < take.length; i += BATCH) {
    try {
      const answers = await batch({ items: take.slice(i, i + BATCH) });
      for (const [path, role] of Object.entries(answers)) {
        const allowed = asModelRole(role);
        if (allowed) labels.set(path, allowed);
        else unsure++;
      }
    } catch (e) {
      failures.push(briefError(e));
    }
  }
  await flushTraces();

  const parts = [`Labelled ${labels.size} of ${items.length} files no convention identified`];
  if (unsure) parts.push(`${unsure} unsure`);
  if (items.length > take.length) parts.push(`${items.length - take.length} over the ${CLASSIFY_CAP}-file limit`);
  if (failures.length) parts.push(`${failures.length} of ${Math.ceil(take.length / BATCH)} batches failed: ${failures[0]}`);
  return { labels, note: parts.join("; ") };
}
