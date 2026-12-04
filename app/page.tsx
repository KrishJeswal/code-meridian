import { auth } from "@clerk/nextjs/server";
import { Suspense } from "react";
import { Landing } from "@/components/landing/landing";
import { Dashboard } from "@/components/workspace/dashboard";
import { WorkspaceFrame } from "@/components/workspace/frame";

// One address, two audiences (D-052): a stranger gets the landing page, a
// signed-in member gets their organization's analyses.
async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { userId } = await auth();
  if (!userId) return <Landing />;
  const error = (await searchParams).error;
  return (
    <WorkspaceFrame>
      <Dashboard notice={typeof error === "string" ? error : null} />
    </WorkspaceFrame>
  );
}

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense>
      <Home searchParams={searchParams} />
    </Suspense>
  );
}
