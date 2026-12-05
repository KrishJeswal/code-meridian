import { redirect } from "next/navigation";
import { beginAnalysis } from "@/lib/analysis/begin";

// The analysis runs in after() inside this request's function, so this is
// its time budget: Vercel Hobby's maximum. A run cut off here is left
// unfinished and shows as stale on the dashboard after five minutes.
export const maxDuration = 300;

// Where the landing page's URL field goes (D-053). Signed out, the proxy
// sends the visitor through sign-in and back here; signed in, this starts
// the analysis (or finds the existing one; one per repository) and lands on
// it. A URL that can't be analysed lands on the dashboard with the reason.
export async function GET(req: Request) {
  const url = new URL(req.url).searchParams.get("url") ?? "";
  const r = await beginAnalysis(url);
  if ("error" in r) redirect(`/?error=${encodeURIComponent(r.error)}`);
  redirect(`/analyses/${r.id}`);
}
