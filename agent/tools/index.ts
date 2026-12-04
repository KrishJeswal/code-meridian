import { tool } from "langchain";
import { z } from "zod";
import { callTool, type Runtime } from "./call";

export const summary = tool((_: Record<string, never>, rt: Runtime) => callTool("summary", {}, rt), {
  name: "summary",
  description: "Overview of the analysed repository: framework, file and edge counts, files per role, the most imported files, and files nothing imports.",
  schema: z.object({}),
});

export const searchFiles = tool(({ query }: { query: string }, rt: Runtime) => callTool("search_files", { query }, rt), {
  name: "search_files",
  description: "Find files whose path contains the given text (case-insensitive), e.g. 'auth', 'middleware', 'db'. Returns exact paths to use with the other tools.",
  schema: z.object({ query: z.string().describe("Part of a file path.") }),
});

export const filesByRole = tool(({ role }: { role: string }, rt: Runtime) => callTool("files_by_role", { role }, rt), {
  name: "files_by_role",
  description: "List files with a given role, e.g. page, route, layout, middleware, controller, service, model, component, hook, config, test. An unknown role returns the roles this repository has.",
  schema: z.object({ role: z.string() }),
});

export const neighbours = tool(({ path }: { path: string }, rt: Runtime) => callTool("neighbours", { path }, rt), {
  name: "neighbours",
  description: "The files a file imports and the files that import it, from the import graph. Needs an exact path.",
  schema: z.object({ path: z.string().describe("Exact repository path, as returned by another tool.") }),
});

export const walk = tool(
  ({ path, direction, depth }: { path: string; direction: "dependents" | "dependencies"; depth?: number }, rt: Runtime) =>
    callTool("walk", { path, direction, depth: depth ?? 2 }, rt),
  {
    name: "walk",
    description:
      "Walk the import graph from one file. direction 'dependents' = what depends on it, i.e. what breaks if it changes; 'dependencies' = what it needs. depth 1-4 steps (default 2). Results are grouped by how many steps away.",
    schema: z.object({
      path: z.string().describe("Exact repository path."),
      direction: z.enum(["dependents", "dependencies"]),
      depth: z.number().int().min(1).max(4).optional(),
    }),
  },
);

export const routes = tool((_: Record<string, never>, rt: Runtime) => callTool("routes", {}, rt), {
  name: "routes",
  description: "The route table: HTTP method, full path and the file that handles it. Only routes recovered exactly from the code are listed.",
  schema: z.object({}),
});

export const TOOLS = [summary, searchFiles, filesByRole, neighbours, walk, routes];
