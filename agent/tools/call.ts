import type { ManagedToolRuntime } from "managed-deepagents";

export type Context = { token?: string };
export type Runtime = ManagedToolRuntime<Record<string, unknown>, Context>;

// Every tool is a thin call to Code Meridian's read-only tool surface. The
// credential comes from the run's context, set by the app for this one
// analysis. The agent never sees it, and never learns which analysis it is
// reading. Errors come back as text the agent can act on, never as a throw
// that ends the run.
const BASE = process.env.CODE_MERIDIAN_URL ?? "http://localhost:3000";

export async function callTool(name: string, args: Record<string, unknown>, runtime: Runtime): Promise<string> {
  const token = runtime.context?.token;
  if (!token) return JSON.stringify({ error: "This conversation has no analysis attached." });
  try {
    const res = await fetch(`${BASE}/api/agent-tools/${name}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(args),
    });
    const body = await res.text();
    return res.ok ? body : JSON.stringify({ error: `Lookup failed (${res.status}).`, detail: body.slice(0, 300) });
  } catch (e) {
    return JSON.stringify({ error: `Lookup failed: ${e instanceof Error ? e.message : String(e)}` });
  }
}
