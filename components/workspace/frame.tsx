import { OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "@/components/meridian-mark";

// The signed-in shell: top bar plus one full-height main (D-005). Used by
// the dashboard at / and by every page under (workspace).
export function WorkspaceFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b border-border bg-surface-sunken px-4">
        <Link href="/" aria-label="Code Meridian: all repositories" className="rounded-md px-1 py-0.5 hover:bg-surface-hover">
          <Wordmark />
        </Link>
        <span className="h-4 w-px bg-border-strong" aria-hidden />
        <OrganizationSwitcher hidePersonal afterCreateOrganizationUrl="/" afterSelectOrganizationUrl="/" afterLeaveOrganizationUrl="/" />
        <Link href="/" className="rounded-md px-2 py-1 text-xs text-text-muted hover:bg-surface-hover hover:text-text">
          Repositories
        </Link>
        <div className="ml-auto flex items-center gap-3">
          <UserButton />
        </div>
      </header>
      <main className="min-h-0 flex-1 overflow-auto">{children}</main>
    </div>
  );
}
