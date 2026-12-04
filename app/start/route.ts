import { redirect } from "next/navigation";
import { beginAnalysis } from "@/lib/analysis/begin";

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
