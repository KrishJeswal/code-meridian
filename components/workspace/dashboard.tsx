import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { Suspense } from "react";
import { AnalyseForm } from "@/components/analysis/analyse-form";
import { DeleteRepository } from "@/components/analysis/delete-repository";
import { StageCell } from "@/components/analysis/stage-cell";
import { isStaleNow } from "@/lib/pipeline/stale";
import { createServerSupabase } from "@/lib/supabase/server";

const LIST_LIMIT = 50;

// Fixed UTC format rather than toLocaleString: this renders on the server,
// whose locale and time zone say nothing about the reader's.
function formatTime(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

const th = "h-7 px-3 font-normal whitespace-nowrap";
const td = "px-3 py-1.5 whitespace-nowrap";

async function OrganizationHeader() {
  const { orgId, sessionClaims } = await auth();
  if (!orgId) return null;
  return (
    <div className="flex min-w-0 items-baseline gap-3">
      <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em]">
        {sessionClaims?.org_name ?? (
          <span className="font-normal text-text-muted">
            session token has no org_name claim
          </span>
        )}
      </h1>
      <span className="truncate font-mono text-[11px] text-text-faint">
        {orgId}
      </span>
    </div>
  );
}

// No organization filter here on purpose: the row-level security policy on
// analyses returns only the active organization's rows, read from the token.
// If another organization's row ever shows up, the policy is the bug.
async function AnalysesList() {
  // Only decides whether the button is drawn. Whether a delete happens is
  // the delete policy's call, read off the same token.
  const { orgRole } = await auth();
  const isAdmin = orgRole === "org:admin";
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("analyses")
    .select(
      "id, status, stage, stage_message, stage_at, commit_sha, created_at, finished_at, files_total, files_parsed, files_skipped, error, project:projects (id, repo_owner, repo_name)",
    )
    .order("created_at", { ascending: false })
    .limit(LIST_LIMIT);

  if (error) throw new Error(`Loading analyses failed: ${error.message}`);

  if (data.length === 0) {
    return (
      <p className="px-3 py-8 text-text-muted">
        This organization hasn&apos;t analysed a repository yet. Paste a public
        GitHub URL above.
      </p>
    );
  }

  return (
    <>
      <table className="w-full border-collapse text-left">
        <thead className="sticky top-0 z-10 bg-surface-sunken text-[11px] text-text-muted">
          <tr className="shadow-[inset_0_-1px_0_var(--border)]">
            <th className={th}>Repository</th>
            <th className={th}>Commit</th>
            <th className={th}>State</th>
            <th className={`${th} text-right`}>Files parsed</th>
            <th className={`${th} text-right`}>Skipped</th>
            <th className={`${th} w-full`}>Started</th>
            {isAdmin ? <th className={th} aria-label="Actions" /> : null}
          </tr>
        </thead>
        <tbody>
          {data.map((a) => (
            <tr
              key={a.id}
              className="border-b border-border align-top hover:bg-surface-raised"
            >
              <td className={`${td} font-mono text-xs font-medium`}>
                {a.project ? (
                  <Link href={`/analyses/${a.id}`} className="hover:text-accent">
                    <span className="text-text-muted">
                      {a.project.repo_owner}/
                    </span>
                    {a.project.repo_name}
                  </Link>
                ) : null}
              </td>
              <td className={`${td} font-mono text-xs text-text-muted`}>
                {a.commit_sha?.slice(0, 7)}
              </td>
              <td className={td}>
                <StageCell
                  id={a.id}
                  initial={{ status: a.status, stage: a.stage, message: a.stage_message }}
                  stale={isStaleNow(a)}
                  error={a.error}
                />
              </td>
              <td className={`${td} text-right font-mono text-xs`}>
                {a.files_parsed !== null && a.files_total !== null ? (
                  <>
                    {a.files_parsed}
                    <span className="text-text-faint">/{a.files_total}</span>
                  </>
                ) : null}
              </td>
              <td className={`${td} text-right font-mono text-xs`}>
                {a.files_skipped}
              </td>
              <td className={`${td} font-mono text-xs text-text-muted`}>
                {formatTime(a.created_at)}
              </td>
              {isAdmin ? (
                <td className={`${td} text-right`}>
                  {a.project ? (
                    <DeleteRepository
                      projectId={a.project.id}
                      name={`${a.project.repo_owner}/${a.project.repo_name}`}
                      blocked={
                        (a.status === "queued" || a.status === "running") && !isStaleNow(a)
                          ? "Still being analysed; delete it once the run finishes."
                          : null
                      }
                    />
                  ) : null}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {data.length === LIST_LIMIT ? (
        <p className="px-3 py-2 text-[11px] text-text-muted">
          Showing the {LIST_LIMIT} most recent.
        </p>
      ) : null}
    </>
  );
}

// The signed-in home. `notice` carries an error from /start (a URL pasted
// into the landing page that couldn't be analysed).
export function Dashboard({ notice }: { notice: string | null }) {
  return (
    <section className="flex min-h-full flex-col">
      <div className="flex h-11 shrink-0 items-center justify-between gap-6 border-b border-border px-3">
        <Suspense>
          <OrganizationHeader />
        </Suspense>
        <AnalyseForm />
      </div>
      {notice ? (
        <p role="alert" className="border-b border-border px-3 py-2 text-xs text-text-muted">
          {notice}
        </p>
      ) : null}
      <Suspense
        fallback={<p className="px-3 py-8 text-text-muted">Loading analyses…</p>}
      >
        <AnalysesList />
      </Suspense>
    </section>
  );
}
