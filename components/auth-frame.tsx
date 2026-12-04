import type { ReactNode } from "react";

// The landing page at / does the explaining now (phase 13), so sign-in and
// sign-up show only Clerk's card.
export function AuthFrame({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 items-center justify-center bg-surface-sunken p-6">{children}</div>;
}
