import { createAdminSupabase } from "@/lib/supabase/admin";

// Vercel's cron calls this once a day (vercel.json). Supabase pauses a free
// project after a week without database activity, which would break the
// public link; one real query a day counts as activity. It reads a count and
// no rows. Vercel sends `Authorization: Bearer $CRON_SECRET`; without the
// secret configured this fails loudly rather than running open.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "CRON_SECRET isn't set." }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Unauthorized." }, { status: 401 });

  const { count, error } = await createAdminSupabase().from("organizations").select("id", { count: "exact", head: true });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true, organizations: count });
}
