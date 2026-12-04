import { existsSync } from "node:fs";
import path from "node:path";
import { loadEnvFile } from "node:process";
import { assertEnv, tracingEnv } from "@/lib/env";

// Scripts outside the web app load the same environment Next.js does, from
// the same files, in the same order of precedence (.env.local wins), and are
// held to the same checks. Imported first by every eval.
const root = path.resolve(__dirname, "..");
for (const file of [".env.local", ".env"]) {
  const p = path.join(root, file);
  if (existsSync(p)) loadEnvFile(p);
}
assertEnv();

// Evals record datasets and experiments in LangSmith; without it there's
// nothing to compare, so they refuse to start instead of scoring quietly.
const t = tracingEnv();
if (!t.enabled) throw new Error(`Evals need LangSmith: ${t.reason}.`);
export const PROJECT = t.project;
