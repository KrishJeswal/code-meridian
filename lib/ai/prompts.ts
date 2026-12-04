import { createHash } from "node:crypto";
import { z } from "zod";

// Bump when a prompt's wording changes: it's in every cache key.
export const PROMPT_VERSION = 1;

export interface Neighbour {
  path: string;
  role: string | null;
  exports: string[] | null;
}

export interface FileFacts {
  repo: string;
  commit: string;
  framework: string;
  path: string;
  role: string | null;
  lines: number | null;
  sha256: string;
  exports: string[] | null;
  imports: Neighbour[];
  importedBy: Neighbour[];
}

export interface FolderMember {
  path: string;
  role: string | null;
  lines: number | null;
  sha256: string;
  exports: string[] | null;
}

export interface FolderFacts {
  repo: string;
  commit: string;
  framework: string;
  label: string;
  members: FolderMember[];
  // Outside file → member it imports, and member → outside file it imports.
  inbound: [string, string][];
  outbound: [string, string][];
}

// Every input that shapes an answer, so the same input is the same key and
// any change (content, neighbours, wording, model) is a new one.
export function cacheKey(kind: string, model: string, facts: unknown): string {
  return createHash("sha256").update(JSON.stringify({ kind, model, v: PROMPT_VERSION, facts })).digest("hex");
}

const FORMAT = `Formatting: plain sentences, plus only these three: \`inline code\` for identifiers, "- " bullets, and **bold** for emphasis. No headings, no links, no tables, no italics, no code blocks.`;

const GROUNDING = `Use only what is given below. Mention a repository file only by its exact path, and only if it appears in the lists below. Never claim two files are connected unless the lists say so; do not guess at other files, packages or behaviour you can't see.`;

function describe(n: Neighbour): string {
  const ex = n.exports === null ? "" : n.exports.length ? `; exports ${n.exports.slice(0, 12).join(", ")}${n.exports.length > 12 ? ", …" : ""}` : "; exports nothing named";
  return `- ${n.path} (${n.role ?? "unidentified"}${ex})`;
}

const MAX_TEXT = 120_000;

export function fileMessages(f: FileFacts, text: string) {
  const body = text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}\n… (truncated at ${MAX_TEXT} characters)` : text;
  return [
    {
      role: "system" as const,
      content: `You explain one file of a ${f.framework} codebase to a developer reading it for the first time: what it does, and how it fits with the files it imports and the files that import it. ${GROUNDING} ${FORMAT} Write 120 to 220 words.`,
    },
    {
      role: "user" as const,
      content: [
        `Repository: ${f.repo} at commit ${f.commit.slice(0, 7)}`,
        `File: ${f.path} (${f.role ?? "unidentified"}, ${f.lines ?? "?"} lines)`,
        `Exports: ${f.exports === null ? "unknown" : f.exports.length ? f.exports.join(", ") : "nothing named"}`,
        "",
        `Repository files it imports (${f.imports.length}):`,
        ...(f.imports.length ? f.imports.map(describe) : ["- none"]),
        "",
        `Repository files that import it (${f.importedBy.length}):`,
        ...(f.importedBy.length ? f.importedBy.map(describe) : ["- none"]),
        "",
        "File text:",
        "<<<",
        body,
        ">>>",
      ].join("\n"),
    },
  ];
}

const MAX_LIST = 400;

export function folderMessages(f: FolderFacts) {
  const list = (pairs: [string, string][], arrow: string) =>
    pairs.length ? [...pairs.slice(0, MAX_LIST).map(([a, b]) => `- ${a} ${arrow} ${b}`), ...(pairs.length > MAX_LIST ? [`- … ${pairs.length - MAX_LIST} more`] : [])] : ["- none"];
  return [
    {
      role: "system" as const,
      content: `You explain a group of files shown as one box on a dependency map of a ${f.framework} codebase. Answer two things: what is in this group, taken as a whole, and why so much of the rest of the repository points at it (or why little does). Talk about the group, not any single file in depth. ${GROUNDING} ${FORMAT} Write 120 to 220 words.`,
    },
    {
      role: "user" as const,
      content: [
        `Repository: ${f.repo} at commit ${f.commit.slice(0, 7)}`,
        `Group: ${f.label} (${f.members.length} files)`,
        "",
        "Files in the group:",
        ...f.members.slice(0, MAX_LIST).map((m) => describe(m).replace(")", `, ${m.lines ?? "?"} lines)`)),
        "",
        `Imports into the group from outside it (${f.inbound.length}):`,
        ...list(f.inbound, "imports"),
        "",
        `Imports from the group to outside it (${f.outbound.length}):`,
        ...list(f.outbound, "imports"),
      ].join("\n"),
    },
  ];
}

// Roles the model may give. Never page, route, controller or any other
// structural role: convention owns those, and they drive the route table.
export const MODEL_ROLES = ["service", "repository", "model", "util", "config", "component", "hook"] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];

export interface ClassifyItem {
  path: string;
  sha256: string;
  exports: string[] | null;
  imports: string[];
  importedBy: string[];
}

export function classifyMessages(framework: string, items: ClassifyItem[]) {
  return [
    {
      role: "system" as const,
      content: `You label files in a ${framework} codebase that no naming convention identified. For each file, pick exactly one role from: ${MODEL_ROLES.join(", ")}, or "unsure" when the path, exports and neighbours don't make it clear. Never invent other roles. Answer only with JSON matching the schema.`,
    },
    {
      role: "user" as const,
      content: items
        .map((i) =>
          [
            `path: ${i.path}`,
            `exports: ${i.exports === null ? "unknown" : i.exports.join(", ") || "nothing named"}`,
            `imports: ${i.imports.slice(0, 15).join(", ") || "none"}`,
            `imported by: ${i.importedBy.slice(0, 15).join(", ") || "none"}${i.importedBy.length > 15 ? ` (+${i.importedBy.length - 15})` : ""}`,
          ].join("\n"),
        )
        .join("\n\n"),
    },
  ];
}

export const CLASSIFY_SCHEMA = {
  type: "object",
  properties: {
    labels: {
      type: "array",
      items: {
        type: "object",
        properties: { path: { type: "string" }, role: { type: "string", enum: [...MODEL_ROLES, "unsure"] } },
        required: ["path", "role"],
      },
    },
  },
  required: ["labels"],
} as const;

const Labels = z.object({ labels: z.array(z.object({ path: z.string(), role: z.string() })) });

export function asModelRole(role: string): ModelRole | null {
  return (MODEL_ROLES as readonly string[]).includes(role) ? (role as ModelRole) : null;
}

// Only roles from the allowed list, only for paths that were asked about.
// Anything else (a structural role, an unknown path, "unsure") is dropped.
export function parseLabels(json: string, asked: ReadonlySet<string>): Map<string, ModelRole> {
  const out = new Map<string, ModelRole>();
  let data: unknown;
  try {
    data = JSON.parse(json.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return out;
  }
  const parsed = Labels.safeParse(data);
  if (!parsed.success) return out;
  for (const l of parsed.data.labels) {
    const role = asModelRole(l.role);
    if (asked.has(l.path) && role) out.set(l.path, role);
  }
  return out;
}
