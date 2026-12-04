import { ts } from "ts-morph";
import type { FileLabel, Framework, FrameworkAdapter, Routes, SourceFile } from "../adapter";
import type { HttpMethod, RouteGap, RouteRecord } from "../contract";
import { REACT_ROLES, hasDirective, hasExport, lineOf, projectRoots, reactLabel, rootOf } from "./shared";

// Next.js only routes these extensions by default (pageExtensions).
const ROUTABLE = /\.(tsx|ts|jsx|js)$/;
const NEXT_CONFIG = /(^|\/)next\.config\.(js|mjs|cjs|ts|mts)$/;

// Every role this adapter can give, in no particular order; the rail's order
// lives in the taxonomy.
export const NEXTJS_ROLES = [
  "page",
  "route",
  "server-action",
  "layout",
  "boundary",
  "metadata",
  "middleware",
  "instrumentation",
  ...REACT_ROLES,
] as const;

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

// The methods a route handler can export, per the route.ts convention.
const ROUTE_METHODS = new Set<HttpMethod>(["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"]);

function stem(file: string): string {
  return file.replace(ROUTABLE, "");
}

// Next uses app/ (or pages/) at the project root, and src/app only when the
// root one is absent.
function routerDir(files: readonly string[], root: string, name: string): string {
  return files.some((f) => f.startsWith(`${root}${name}/`)) ? `${name}/` : `src/${name}/`;
}

interface Project {
  root: string;
  app: string;
  pages: string;
}

function conventionLabel(rel: string, p: Project): FileLabel | null {
  if (!ROUTABLE.test(rel)) return null;
  const name = (s: string): FileLabel => ({ role: s, reachedByFramework: true });

  if (/^(src\/)?(middleware|proxy)\.(ts|js)$/.test(rel)) return name("middleware");
  if (/^(src\/)?instrumentation(-client)?\.(ts|js)$/.test(rel)) return name("instrumentation");

  if (rel.startsWith(p.app)) {
    const segments = rel.slice(p.app.length).split("/");
    const file = stem(segments.pop() ?? "");
    // A folder starting with "_" is private: nothing under it is routed.
    if (segments.some((s) => s.startsWith("_"))) return null;
    const role = APP_FILES[file];
    return role ? name(role) : null;
  }

  if (rel.startsWith(p.pages)) {
    const inner = rel.slice(p.pages.length);
    if (inner.startsWith("api/")) return name("route");
    return name(PAGES_SPECIAL[stem(inner)] ?? "page");
  }
  return null;
}

type Path = { path: string } | { gap: string; detail: string };

// The URL path an app/ page or route.ts answers on, from its folders alone.
// Route groups drop out. Parallel slots and intercepting routes change what
// renders at a URL in ways the folders don't fully say, so they get no path.
function appPath(segments: readonly string[]): Path {
  const kept: string[] = [];
  for (const s of segments) {
    if (s.startsWith("@")) return { gap: "parallel-route-slot", detail: `${s} is a parallel route slot` };
    if (s.startsWith("(.")) return { gap: "intercepting-route", detail: `${s} intercepts another route` };
    if (/^\(.+\)$/.test(s)) continue;
    kept.push(s);
  }
  return { path: `/${kept.join("/")}` };
}

function pagesPath(inner: string): string {
  const p = stem(inner).replace(/(^|\/)index$/, "");
  return `/${p}`;
}

// Methods a route.ts exports by name: function declarations, exported
// consts, and export specifiers (export { handler as GET }).
function exportedMethods(sf: ts.SourceFile, file: string, gaps: RouteGap[]): { method: HttpMethod; line: number }[] {
  const out: { method: HttpMethod; line: number }[] = [];
  const add = (name: string, node: ts.Node) => {
    if (ROUTE_METHODS.has(name as HttpMethod)) out.push({ method: name as HttpMethod, line: lineOf(sf, node) });
  };
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && hasExport(st) && st.name) add(st.name.text, st);
    else if (ts.isVariableStatement(st) && hasExport(st)) {
      for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) add(d.name.text, d);
    } else if (ts.isExportDeclaration(st) && !st.isTypeOnly) {
      if (!st.exportClause)
        gaps.push({ file, line: lineOf(sf, st), reason: "export-star", detail: "export * may export more methods than the ones named here" });
      else if (ts.isNamedExports(st.exportClause))
        for (const el of st.exportClause.elements) if (!el.isTypeOnly) add(el.name.text, el);
    }
  }
  return out;
}

function nextFramework(projects: readonly Project[]): Framework {
  const projectOf = (file: string) => {
    const root = rootOf(
      projects.map((p) => p.root),
      file,
    );
    return root === null ? null : (projects.find((p) => p.root === root) ?? null);
  };

  return {
    label({ path: file, source }) {
      const p = projectOf(file);
      const convention = p ? conventionLabel(file.slice(p.root.length), p) : null;
      if (convention) return convention;
      if (source && hasDirective(source, "use server")) return { role: "server-action", reachedByFramework: false };
      return reactLabel(file);
    },

    routes(files: readonly SourceFile[]): Routes {
      const routes: RouteRecord[] = [];
      const gaps: RouteGap[] = [];
      // basePath and i18n prefix every path from inside next.config, which
      // can compute them, so a project that sets either gets no paths.
      const prefixed = new Set(
        files.filter((f) => NEXT_CONFIG.test(f.path) && f.source && /\b(basePath|i18n)\b/.test(f.source.text)).map((f) => f.path.replace(NEXT_CONFIG, "$1")),
      );

      for (const f of files) {
        const p = projectOf(f.path);
        if (!p || !f.source) continue;
        const rel = f.path.slice(p.root.length);
        const label = conventionLabel(rel, p);
        if (label?.role !== "page" && label?.role !== "route") continue;
        const gap = (reason: string, detail: string) => gaps.push({ file: f.path, line: 1, reason, detail });
        if (prefixed.has(p.root)) {
          gap("base-path-or-i18n", "next.config sets basePath or i18n, which prefixes every path");
          continue;
        }

        let found: Path;
        if (rel.startsWith(p.app)) {
          const segments = rel.slice(p.app.length).split("/");
          segments.pop();
          found = appPath(segments);
        } else {
          const inner = rel.slice(p.pages.length);
          if (inner.startsWith("api/")) {
            gap("method-not-in-syntax", "a pages/api handler receives every method; which it answers is decided at runtime");
            continue;
          }
          found = { path: pagesPath(inner) };
        }
        if ("gap" in found) {
          gap(found.gap, found.detail);
          continue;
        }

        if (label.role === "page") {
          // Next serves every page on GET.
          routes.push({ file: f.path, line: 1, method: "GET", path: found.path });
        } else {
          const methods = exportedMethods(f.source, f.path, gaps);
          if (methods.length === 0 && !gaps.some((g) => g.file === f.path))
            gap("no-method-export", "route.ts exports none of GET, HEAD, POST, PUT, DELETE, PATCH, OPTIONS by name");
          for (const m of methods) routes.push({ file: f.path, line: m.line, method: m.method, path: found.path });
        }
      }
      return { routes, gaps };
    },
  };
}

export const nextjsAdapter: FrameworkAdapter = {
  id: "nextjs",
  detect(repo) {
    const configRoots = repo.files.flatMap((f) => {
      const m = NEXT_CONFIG.exec(f);
      return m ? [f.slice(0, m.index + m[1].length)] : [];
    });
    const roots = projectRoots(repo, "next", configRoots);
    if (roots.length === 0) return null;
    return nextFramework(
      roots.map((root) => ({ root, app: routerDir(repo.files, root, "app"), pages: routerDir(repo.files, root, "pages") })),
    );
  },
};
