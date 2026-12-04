// NEXT_PUBLIC_ values are inlined at build time only when referenced as
// literal `process.env.NAME` expressions, so each one is spelled out here.
// Read on call, not at import, so a script that loads .env files after its
// imports (evals/env.ts) still sees them.
const values = () => ({
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL,
  NEXT_PUBLIC_CLERK_SIGN_UP_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL,
  NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL:
    process.env.NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL,
  NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL:
    process.env.NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL,
});

const serverOnly = [
  "CLERK_SECRET_KEY",
  "CLERK_WEBHOOK_SIGNING_SECRET",
  "SUPABASE_SECRET_KEY",
  "GEMINI_API_KEY",
] as const;

// Called from next.config.ts, which runs before dev, build and start, so a
// missing value stops the process on boot instead of surfacing as a Clerk or
// Supabase error deep inside a request.
export function assertEnv(): void {
  const missing = [
    ...Object.entries(values())
      .filter(([, v]) => !v?.trim())
      .map(([k]) => k),
    ...serverOnly.filter((k) => !process.env[k]?.trim()),
  ];
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables:\n  ${missing.join("\n  ")}\nSet them in .env.local.`,
    );
  }
}

export function supabaseEnv(): { url: string; publishableKey: string } {
  const v = values();
  const url = v.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = v.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url?.trim() || !publishableKey?.trim()) {
    throw new Error("Supabase environment variables are missing");
  }
  return { url, publishableKey };
}

export function geminiApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key?.trim()) throw new Error("GEMINI_API_KEY is missing");
  return key;
}

// Tracing is optional: calls work without it. What's missing is reported
// instead of failing, so an absent key never looks like a quiet, working
// setup.
export function tracingEnv(): { enabled: true; project: string } | { enabled: false; reason: string } {
  if (!process.env.LANGSMITH_API_KEY?.trim()) return { enabled: false, reason: "LANGSMITH_API_KEY isn't set" };
  if (process.env.LANGSMITH_TRACING !== "true") return { enabled: false, reason: "LANGSMITH_TRACING isn't \"true\"" };
  return { enabled: true, project: process.env.LANGSMITH_PROJECT?.trim() || "default" };
}

export function supabaseSecretKey(): string {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key?.trim()) throw new Error("SUPABASE_SECRET_KEY is missing");
  return key;
}
