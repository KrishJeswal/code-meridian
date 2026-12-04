import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

// A client that acts as an analysis-scoped token (lib/agent/token.ts). The
// database verifies it and its policies narrow every read to that one
// analysis; this client holds no key that bypasses row-level security.
export function createScopedSupabase(token: string): SupabaseClient<Database> {
  const { url, publishableKey } = supabaseEnv();
  return createClient<Database>(url, publishableKey, {
    accessToken: async () => token,
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
