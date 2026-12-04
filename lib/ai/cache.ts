import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Db = SupabaseClient<Database>;

const UNIQUE_VIOLATION = "23505";
const IN_CHUNK = 100;

// orgId is only for the secret-key client the pipeline uses, which bypasses
// row-level security. A user's client gets its organization's rows from the
// policy and passes nothing.
export async function readCache(db: Db, hashes: readonly string[], orgId?: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < hashes.length; i += IN_CHUNK) {
    let q = db.from("explanations").select("input_hash, body").in("input_hash", hashes.slice(i, i + IN_CHUNK));
    if (orgId) q = q.eq("org_id", orgId);
    const { data, error } = await q;
    if (error) throw new Error(`Reading the explanation cache failed: ${error.message}`);
    for (const r of data ?? []) out.set(r.input_hash, r.body);
  }
  return out;
}

// Write-once: the same key always means the same input, so a concurrent
// writer that got there first is fine.
export async function writeCache(db: Db, rows: { orgId: string; hash: string; model: string; body: string }[]): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await db
    .from("explanations")
    .insert(rows.map((r) => ({ org_id: r.orgId, input_hash: r.hash, model: r.model, body: r.body })));
  if (!error) return;
  if (error.code !== UNIQUE_VIOLATION) throw new Error(`Writing the explanation cache failed: ${error.message}`);
  for (const r of rows) {
    const one = await db.from("explanations").insert({ org_id: r.orgId, input_hash: r.hash, model: r.model, body: r.body });
    if (one.error && one.error.code !== UNIQUE_VIOLATION) throw new Error(`Writing the explanation cache failed: ${one.error.message}`);
  }
}
