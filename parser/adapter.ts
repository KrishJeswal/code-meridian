import type { ts } from "ts-morph";
import type { RouteGap, RouteRecord } from "./contract";

// Framework knowledge lives behind this interface, in parser/adapters/, and
// nowhere else in the parser. An adapter may only label what the parser
// already found and read routes out of its syntax; it never adds files or
// edges.
export interface RepositoryContext {
  root: string;
  files: readonly string[];
  // Absolute paths, as the walk found them.
  packageJsonPaths: readonly string[];
}

export interface FileLabel {
  role: string;
  // Loaded by the framework or a tool by convention (a page, a route, a
  // config file, a test), so an empty import list says nothing about whether
  // it's used.
  reachedByFramework: boolean;
}

// A parsed file. source is null when the file was skipped (declaration file,
// syntax error, too large), so nothing can be read from its syntax.
export interface SourceFile {
  path: string;
  source: ts.SourceFile | null;
}

export interface Routes {
  routes: RouteRecord[];
  // Route declarations whose method or full path the syntax doesn't settle.
  // They're reported, never shown as routes.
  gaps: RouteGap[];
}

export interface Framework {
  label(file: SourceFile): FileLabel | null;
  // Whole-repository, because some frameworks set part of every path in one
  // file (a global prefix).
  routes(files: readonly SourceFile[]): Routes;
}

export interface FrameworkAdapter {
  id: string;
  // Null when the framework isn't present. Otherwise bound to this
  // repository, so per-repo facts (where the app lives) are worked out once.
  detect(repo: RepositoryContext): Framework | null;
}

// Test runners and build tools load these by name in any repository, so they
// aren't any one framework's knowledge.
const TEST_FILE = /\.(test|spec|e2e-spec)\.[cm]?[jt]sx?$/;
const TEST_DIR = /(^|\/)__tests__\//;
const CONFIG_FILE = /(^|\/)([^/]+\.config|\.[\w-]+rc)\.[cm]?[jt]s$/;

export function genericLabel(path: string): FileLabel | null {
  if (CONFIG_FILE.test(path)) return { role: "config", reachedByFramework: true };
  if (TEST_FILE.test(path) || TEST_DIR.test(path)) return { role: "test", reachedByFramework: true };
  return null;
}

export const GENERIC_ROLES = ["config", "test"] as const;

export interface Selected {
  id: string;
  label(file: SourceFile): FileLabel | null;
  routes(files: readonly SourceFile[]): Routes;
}

// Fixed order, first match wins. Nothing matching still labels config and
// tests, and has no routes.
export function selectAdapter(adapters: readonly FrameworkAdapter[], repo: RepositoryContext): Selected {
  for (const a of adapters) {
    const f = a.detect(repo);
    if (f) return { id: a.id, label: (file) => genericLabel(file.path) ?? f.label(file), routes: (files) => f.routes(files) };
  }
  return { id: "none", label: (file) => genericLabel(file.path), routes: () => ({ routes: [], gaps: [] }) };
}
