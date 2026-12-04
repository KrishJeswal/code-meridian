"use client";

import { useAuth } from "@clerk/nextjs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useMemo } from "react";
import { supabaseEnv } from "@/lib/env";
import type { Database } from "./database.types";

// The browser client carries the Clerk session token, like the server one:
// the realtime socket is opened with it, and the policy on
// realtime.messages reads the organization from it. A bare client would be
// refused by every private channel.
export function useBrowserSupabase(): SupabaseClient<Database> {
  const { getToken } = useAuth();
  return useMemo(() => {
    const { url, publishableKey } = supabaseEnv();
    return createClient<Database>(url, publishableKey, {
      accessToken: async () => (await getToken()) ?? null,
    });
  }, [getToken]);
}
