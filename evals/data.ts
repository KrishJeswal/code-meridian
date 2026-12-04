import { createHash } from "node:crypto";
import type { Client, Example } from "langsmith";
import { loadAnalysisFacts, type AnalysisFacts } from "@/lib/ai/facts";
import { createAdminSupabase } from "@/lib/supabase/admin";

// Evals read stored analyses with the secret key: they run outside any
// request, as tooling, never on behalf of a user.
export const db = createAdminSupabase();

export async function completeAnalyses(): Promise<{ id: string; repo: string; facts: AnalysisFacts }[]> {
  const { data, error } = await db
    .from("analyses")
    .select("id, project:projects (repo_owner, repo_name)")
    .eq("status", "complete")
    .order("created_at");
  if (error) throw new Error(error.message);
  const out = [];
  for (const a of data ?? []) {
    if (!a.project) continue;
    out.push({ id: a.id, repo: `${a.project.repo_owner}/${a.project.repo_name}`, facts: await loadAnalysisFacts(db, a.id) });
  }
  return out;
}

// A stable, content-addressed dataset: the same examples always land in the
// same dataset, so experiments run on different days compare like for like.
export async function ensureDataset(
  client: Client,
  prefix: string,
  description: string,
  examples: { inputs: Record<string, unknown>; outputs: Record<string, unknown>; metadata?: Record<string, unknown> }[],
): Promise<string> {
  const hash = createHash("sha256").update(JSON.stringify(examples)).digest("hex").slice(0, 8);
  const name = `${prefix}-${hash}`;
  if (await client.hasDataset({ datasetName: name })) return name;
  const ds = await client.createDataset(name, { description });
  await client.createExamples(
    examples.map((e) => ({ dataset_id: ds.id, inputs: e.inputs, reference_outputs: e.outputs, metadata: e.metadata })),
  );
  return name;
}

export function byShaOrder<T extends { sha256: string }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => (a.sha256 < b.sha256 ? -1 : a.sha256 > b.sha256 ? 1 : 0));
}

export type { Example };
