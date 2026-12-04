import { readFileSync } from "node:fs";
import path from "node:path";
import { ts } from "ts-morph";
import type { FileLabel, RepositoryContext } from "../adapter";

export function readPackageJson(file: string): Record<string, unknown> | null {
  try {
    const pkg: unknown = JSON.parse(readFileSync(file, "utf8"));
    return typeof pkg === "object" && pkg !== null ? (pkg as Record<string, unknown>) : null;
  } catch {
    // An unreadable package.json is the resolver's to report, not ours.
    return null;
  }
}

export type DependencyKind = "dependencies" | "devDependencies";

export function declares(
  pkg: Record<string, unknown> | null,
  name: string,
  kinds: readonly DependencyKind[] = ["dependencies", "devDependencies"],
): boolean {
  if (!pkg) return false;
  for (const key of kinds) {
    const deps = pkg[key];
    if (typeof deps === "object" && deps !== null && name in deps) return true;
  }
  return false;
}

// Directories (repo-relative, "" for the root, else ending in "/") holding a
// package.json that declares `dependency`, deepest first so a file belongs to
// the innermost project.
export function projectRoots(
  repo: RepositoryContext,
  dependency: string,
  extra: readonly string[] = [],
  kinds?: readonly DependencyKind[],
): string[] {
  const roots = new Set(extra);
  for (const pj of repo.packageJsonPaths) {
    if (!declares(readPackageJson(pj), dependency, kinds)) continue;
    const rel = path.relative(repo.root, path.dirname(pj)).split(path.sep).join("/");
    roots.add(rel === "" ? "" : `${rel}/`);
  }
  return [...roots].sort((a, b) => b.length - a.length);
}

export function rootOf(roots: readonly string[], file: string): string | null {
  return roots.find((r) => file.startsWith(r)) ?? null;
}

const COMPONENT = /^[A-Z][A-Za-z0-9]*\.(tsx|jsx)$/;
// useThing.ts and use-thing.ts: the name React's lint rules key hooks on.
const HOOK = /^use(?:[A-Z][A-Za-z0-9]*|-[a-z0-9][a-z0-9-]*)\.[cm]?[jt]sx?$/;

// React's naming conventions, shared by every adapter whose framework is
// React underneath. Nothing reaches these by convention: something imports
// them, so the import graph still decides whether they're used.
export function reactLabel(file: string): FileLabel | null {
  const base = file.slice(file.lastIndexOf("/") + 1);
  if (HOOK.test(base)) return { role: "hook", reachedByFramework: false };
  if (COMPONENT.test(base)) return { role: "component", reachedByFramework: false };
  return null;
}

export const REACT_ROLES = ["component", "hook"] as const;

// A directive is a string-literal statement in the file's prologue, before
// any other statement.
export function hasDirective(sf: ts.SourceFile, directive: string): boolean {
  for (const st of sf.statements) {
    if (!ts.isExpressionStatement(st) || !ts.isStringLiteral(st.expression)) return false;
    if (st.expression.text === directive) return true;
  }
  return false;
}

export function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

export function hasExport(node: ts.Node): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

// A string literal, or an array literal of nothing but string literals.
// Anything else (a variable, a template with substitutions, a call) is null:
// its value isn't in the syntax.
export function literalStrings(node: ts.Expression): string[] | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isArrayLiteralExpression(node)) {
    const out: string[] = [];
    for (const el of node.elements) {
      if (!ts.isStringLiteral(el) && !ts.isNoSubstitutionTemplateLiteral(el)) return null;
      out.push(el.text);
    }
    return out;
  }
  return null;
}
