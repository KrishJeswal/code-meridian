import { readFileSync } from "node:fs";
import path from "node:path";
import type { FileLabel, FrameworkAdapter, Labeller, RepositoryContext } from "./adapter";

// Next.js only routes these extensions by default (pageExtensions).
const ROUTABLE = /\.(tsx|ts|jsx|js)$/;
const NEXT_CONFIG = /(^|\/)next\.config\.(js|mjs|cjs|ts|mts)$/;

// Test runners and build tools load these by name; nothing imports them.
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const TEST_DIR = /(^|\/)__tests__\//;
const CONFIG_FILE = /(^|\/)([^/]+\.config|\.[\w-]+rc)\.[cm]?[jt]s$/;

const APP_FILES: Record<string, string> = {
  page: "page",
  layout: "layout",
  template: "layout",
  default: "layout",
  route: "route",
  loading: "boundary",
  error: "boundary",
  "global-error": "boundary",
  "not-found": "boundary",
  forbidden: "boundary",
  unauthorized: "boundary",
  icon: "metadata",
  "apple-icon": "metadata",
  "opengraph-image": "metadata",
  "twitter-image": "metadata",
  sitemap: "metadata",
  robots: "metadata",
  manifest: "metadata",
};

const PAGES_SPECIAL: Record<string, string> = {
  _app: "layout",
  _document: "layout",
  _error: "boundary",
  "404": "boundary",
  "500": "boundary",
};

function declaresNext(packageJson: string): boolean {
  try {
    const pkg: unknown = JSON.parse(readFileSync(packageJson, "utf8"));
    if (typeof pkg !== "object" || pkg === null) return false;
    for (const key of ["dependencies", "devDependencies"] as const) {
      const deps: unknown = (pkg as Record<string, unknown>)[key];
      if (typeof deps === "object" && deps !== null && "next" in deps) return true;
    }
  } catch {
    // An unreadable package.json is the resolver's to report, not ours.
  }
  return false;
}

// Directories (repo-relative, "" for the root, else ending in "/") that are a
// Next.js project: they hold a next.config or a package.json declaring next.
function nextRoots(repo: RepositoryContext): string[] {
  const roots = new Set<string>();
  for (const f of repo.files) {
    const m = NEXT_CONFIG.exec(f);
    if (m) roots.add(f.slice(0, m.index + m[1].length));
  }
  for (const pj of repo.packageJsonPaths) {
    if (!declaresNext(pj)) continue;
    const rel = path.relative(repo.root, path.dirname(pj)).split(path.sep).join("/");
    roots.add(rel === "" ? "" : `${rel}/`);
  }
  // Deepest first, so a file belongs to the innermost project.
  return [...roots].sort((a, b) => b.length - a.length);
}

function stem(file: string): string {
  return file.replace(ROUTABLE, "");
}

// Next uses app/ (or pages/) at the project root, and src/app only when the
// root one is absent.
function routerDir(files: readonly string[], root: string, name: string): string {
  return files.some((f) => f.startsWith(`${root}${name}/`)) ? `${root}${name}/` : `${root}src/${name}/`;
}

function labelInProject(rel: string, appDir: string, pagesDir: string): FileLabel | null {
  if (!ROUTABLE.test(rel)) return null;
  const name = (s: string): FileLabel => ({ role: s, reachedByFramework: true });

  if (/^(src\/)?(middleware|proxy)\.(ts|js)$/.test(rel)) return name("middleware");
  if (/^(src\/)?instrumentation(-client)?\.(ts|js)$/.test(rel)) return name("instrumentation");

  if (rel.startsWith(appDir)) {
    const segments = rel.slice(appDir.length).split("/");
    const file = stem(segments.pop() ?? "");
    // A folder starting with "_" is private: nothing under it is routed.
    if (segments.some((s) => s.startsWith("_"))) return null;
    const role = APP_FILES[file];
    return role ? name(role) : null;
  }

  if (rel.startsWith(pagesDir)) {
    const inner = rel.slice(pagesDir.length);
    if (inner.startsWith("api/")) return name("route");
    return name(PAGES_SPECIAL[stem(inner)] ?? "page");
  }
  return null;
}

export const nextjsAdapter: FrameworkAdapter = {
  id: "nextjs",
  detect(repo): Labeller | null {
    const roots = nextRoots(repo);
    if (roots.length === 0) return null;
    const dirs = roots.map((root) => ({
      root,
      app: routerDir(repo.files, root, "app").slice(root.length),
      pages: routerDir(repo.files, root, "pages").slice(root.length),
    }));

    return (file) => {
      if (CONFIG_FILE.test(file)) return { role: "config", reachedByFramework: true };
      if (TEST_FILE.test(file) || TEST_DIR.test(file)) return { role: "test", reachedByFramework: true };
      const project = dirs.find((d) => file.startsWith(d.root));
      if (!project) return null;
      return labelInProject(file.slice(project.root.length), project.app, project.pages);
    };
  },
};
