import { ts } from "ts-morph";
import type { FileLabel, FrameworkAdapter, Routes, SourceFile } from "../adapter";
import type { HttpMethod, RouteGap, RouteRecord } from "../contract";
import { lineOf, literalStrings, projectRoots, rootOf } from "./shared";

// The Nest CLI's generators name every building block by suffix
// (users.controller.ts), and the suffix is the role.
const SUFFIXES: Record<string, string> = {
  controller: "controller",
  resolver: "resolver",
  gateway: "gateway",
  service: "service",
  module: "module",
  entity: "entity",
  dto: "dto",
  guard: "guard",
  interceptor: "interceptor",
  pipe: "pipe",
  filter: "filter",
  middleware: "middleware",
  strategy: "strategy",
  decorator: "decorator",
};

export const NESTJS_ROLES = [...new Set(Object.values(SUFFIXES)), "bootstrap"] as const;

const SUFFIX = /\.([a-z]+)\.[cm]?[jt]s$/;
// nest-cli.json's default entryFile, which `nest start` runs.
const BOOTSTRAP = /^src\/main\.[cm]?[jt]s$/;

const METHOD_DECORATORS: Record<string, HttpMethod> = {
  Get: "GET",
  Post: "POST",
  Put: "PUT",
  Delete: "DELETE",
  Patch: "PATCH",
  Options: "OPTIONS",
  Head: "HEAD",
  All: "ALL",
};

// Local name → name exported by @nestjs/common, so `import { Get as G }`
// still counts and a Get() from another library doesn't.
function nestImports(sf: ts.SourceFile): Map<string, string> {
  const out = new Map<string, string>();
  for (const st of sf.statements) {
    if (!ts.isImportDeclaration(st) || !ts.isStringLiteral(st.moduleSpecifier) || st.moduleSpecifier.text !== "@nestjs/common") continue;
    const named = st.importClause?.namedBindings;
    if (named && ts.isNamedImports(named))
      for (const el of named.elements) out.set(el.name.text, (el.propertyName ?? el.name).text);
  }
  return out;
}

function decoratorCall(d: ts.Decorator, imports: Map<string, string>): { name: string; args: readonly ts.Expression[] } | null {
  const e = d.expression;
  if (!ts.isCallExpression(e) || !ts.isIdentifier(e.expression)) return null;
  const name = imports.get(e.expression.text);
  return name ? { name, args: e.arguments } : null;
}

function decorators(node: ts.Node): readonly ts.Decorator[] {
  return ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
}

type Paths = { paths: string[] } | { gap: string; detail: string };

// @Controller(), @Controller('users'), @Controller(['a', 'b']) or
// @Controller({ path: 'users' }). Host and version options change which
// requests reach it, so those controllers get no routes.
function controllerPaths(args: readonly ts.Expression[]): Paths {
  if (args.length === 0) return { paths: [""] };
  const [arg] = args;
  const lit = literalStrings(arg);
  if (lit) return { paths: lit };
  if (ts.isObjectLiteralExpression(arg)) {
    let paths: string[] = [""];
    for (const p of arg.properties) {
      const key = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null;
      if (key === "path" && ts.isPropertyAssignment(p)) {
        const v = literalStrings(p.initializer);
        if (!v) return { gap: "path-not-literal", detail: "the controller path isn't a literal" };
        paths = v;
      } else return { gap: "controller-option", detail: `@Controller sets ${key ?? "a computed option"}, which changes which requests reach it` };
    }
    return { paths };
  }
  return { gap: "path-not-literal", detail: "the controller path isn't a literal" };
}

function methodPaths(args: readonly ts.Expression[]): Paths {
  if (args.length === 0) return { paths: [""] };
  const lit = literalStrings(args[0]);
  return lit ? { paths: lit } : { gap: "path-not-literal", detail: "the method's path isn't a literal" };
}

// Nest joins the pieces with single slashes and no trailing slash.
function join(parts: readonly string[]): string {
  const segs = parts.flatMap((p) => p.split("/")).filter((s) => s !== "");
  return `/${segs.join("/")}`;
}

interface Bootstrap {
  prefix: string;
  // Set when something app-wide changes every path in a way the syntax
  // doesn't pin down; then no route is shown.
  blocked: { reason: string; detail: string } | null;
}

function callsTo(sf: ts.SourceFile, method: string): ts.CallExpression[] {
  const out: ts.CallExpression[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === method) out.push(n);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

function bootstrap(files: readonly SourceFile[]): Bootstrap {
  const prefixes: ts.CallExpression[] = [];
  for (const f of files) {
    if (!f.source) continue;
    if (callsTo(f.source, "enableVersioning").length > 0)
      return { prefix: "", blocked: { reason: "versioning-enabled", detail: `${f.path} enables versioning, which adds a version to paths` } };
    if (/\bRouterModule\.register\b/.test(f.source.text) && f.source.text.includes("@nestjs/core"))
      return { prefix: "", blocked: { reason: "router-module", detail: `${f.path} uses RouterModule, which prefixes module paths` } };
    prefixes.push(...callsTo(f.source, "setGlobalPrefix"));
  }
  if (prefixes.length === 0) return { prefix: "", blocked: null };
  const [call] = prefixes;
  const lit = prefixes.length === 1 && call.arguments.length === 1 ? literalStrings(call.arguments[0]) : null;
  if (lit && lit.length === 1 && !ts.isArrayLiteralExpression(call.arguments[0])) return { prefix: lit[0], blocked: null };
  return {
    prefix: "",
    blocked: { reason: "global-prefix-not-literal", detail: "setGlobalPrefix is called more than once, with options, or with a value that isn't a literal" },
  };
}

function nestRoutes(files: readonly SourceFile[]): Routes {
  const routes: RouteRecord[] = [];
  const gaps: RouteGap[] = [];
  const app = bootstrap(files);

  for (const f of files) {
    const sf = f.source;
    if (!sf) continue;
    const imports = nestImports(sf);
    if (![...imports.values()].includes("Controller")) continue;
    const visit = (n: ts.Node) => {
      if (ts.isClassDeclaration(n) || ts.isClassExpression(n)) {
        const ctrl = decorators(n)
          .map((d) => decoratorCall(d, imports))
          .find((c) => c?.name === "Controller");
        if (ctrl) controller(n, ctrl.args);
      }
      ts.forEachChild(n, visit);
    };
    const controller = (cls: ts.ClassDeclaration | ts.ClassExpression, args: readonly ts.Expression[]) => {
      const gap = (node: ts.Node, reason: string, detail: string) => gaps.push({ file: f.path, line: lineOf(sf, node), reason, detail });
      if (cls.heritageClauses?.some((h) => h.token === ts.SyntaxKind.ExtendsKeyword))
        gap(cls, "inherited-handlers", "the controller extends a class whose handlers are also routes here");
      const base = controllerPaths(args);
      for (const member of cls.members) {
        if (!ts.isMethodDeclaration(member)) continue;
        const calls = decorators(member).flatMap((d) => decoratorCall(d, imports) ?? []);
        const http = calls.filter((c) => c.name in METHOD_DECORATORS);
        if (http.length === 0) continue;
        if (app.blocked) {
          gap(member, app.blocked.reason, app.blocked.detail);
          continue;
        }
        if ("gap" in base) {
          gap(member, base.gap, base.detail);
          continue;
        }
        if (calls.some((c) => c.name === "Version")) {
          gap(member, "versioned-handler", "@Version adds a version to the path");
          continue;
        }
        for (const h of http) {
          const own = methodPaths(h.args);
          if ("gap" in own) {
            gap(member, own.gap, own.detail);
            continue;
          }
          for (const b of base.paths)
            for (const p of own.paths) {
              const path = join([app.prefix, b, p]);
              const method = METHOD_DECORATORS[h.name];
              if (!routes.some((r) => r.file === f.path && r.method === method && r.path === path))
                routes.push({ file: f.path, line: lineOf(sf, member), method, path });
            }
        }
      }
    };
    visit(sf);
  }
  return { routes, gaps };
}

export const nestjsAdapter: FrameworkAdapter = {
  id: "nestjs",
  detect(repo) {
    const roots = projectRoots(repo, "@nestjs/core");
    if (roots.length === 0) return null;
    return {
      label({ path: file }): FileLabel | null {
        const root = rootOf(roots, file);
        if (root !== null && BOOTSTRAP.test(file.slice(root.length))) return { role: "bootstrap", reachedByFramework: true };
        const m = SUFFIX.exec(file);
        const role = m ? SUFFIXES[m[1]] : undefined;
        return role ? { role, reachedByFramework: false } : null;
      },
      routes: nestRoutes,
    };
  },
};
