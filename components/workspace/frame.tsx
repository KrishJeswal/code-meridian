import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/meridian-mark";

// The signed-in shell: top bar plus one full-height main (D-005). Used by
// the dashboard at / and by every page under (workspace).
export function WorkspaceFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-10 shrink-0 items-center gap-3 border-b border-border bg-surface-raised px-3">
        <Link href="/" aria-label="Code Meridian: all analyses">
          <Wordmark />
        </Link>
        <span className="h-4 w-px bg-border-strong" aria-hidden />
        <OrganizationSwitcher hidePersonal afterCreateOrganizationUrl="/" afterSelectOrganizationUrl="/" afterLeaveOrganizationUrl="/" />
        <Link href="/" className="text-xs text-text-muted hover:text-text">
          Analyses
        </Link>
        <div className="ml-auto flex items-center gap-3">
          <UserButton />
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-auto">{children}</main>
    </div>
  );
}
