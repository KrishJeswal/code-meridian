import path from "node:path";
import type { FrameworkAdapter } from "../adapter";
import { projectRoots, readPackageJson, rootOf } from "./shared";

// Express has no file conventions of its own; these are the folder names
// its projects use, in both spellings because real repositories use both.
const FOLDERS: Record<string, string> = {
  routes: "router",
  route: "router",
  routers: "router",
  router: "router",
  controllers: "controller",
  controller: "controller",
  middleware: "middleware",
  middlewares: "middleware",
  validators: "validator",
  validator: "validator",
  validations: "validator",
  validation: "validator",
  services: "service",
  service: "service",
  models: "model",
  model: "model",
  views: "view",
  view: "view",
  config: "config",
  configs: "config",
};

export const EXPRESS_ROLES = [...new Set(Object.values(FOLDERS)), "entry"] as const;

// `node server.js`, `nodemon src/index.js`: the first argument that is a
// path is the file the start script runs.
const START = /(?:^|&&|;)\s*(?:node|nodemon)\s+(?:--?[\w-]+(?:=\S+)?\s+)*([^\s&;|]+\.[cm]?js)\b/;

function entries(absRoot: string, root: string, files: ReadonlySet<string>): string[] {
  const pkg = readPackageJson(path.join(absRoot, "package.json"));
  if (!pkg) return [];
  const out: string[] = [];
  const add = (p: unknown) => {
    if (typeof p !== "string") return;
    const rel = root + path.posix.normalize(p.replace(/^\.\//, ""));
    for (const candidate of [rel, `${rel}.js`, `${rel}/index.js`]) if (files.has(candidate)) return void out.push(candidate);
  };
  add(pkg.main);
  const scripts = pkg.scripts;
  if (typeof scripts === "object" && scripts !== null) {
    const start = (scripts as Record<string, unknown>).start;
    if (typeof start === "string") add(START.exec(start)?.[1]);
  }
  return out;
}

export const expressAdapter: FrameworkAdapter = {
  id: "express",
  detect(repo) {
    // A runtime dependency only: a library that spins up Express in its tests
    // (devDependencies) isn't an Express app.
    const roots = projectRoots(repo, "express", [], ["dependencies"]);
    if (roots.length === 0) return null;
    const files = new Set(repo.files);
    const entry = new Set(roots.flatMap((r) => entries(path.join(repo.root, r), r, files)));
    return {
      label({ path: file }) {
        if (entry.has(file)) return { role: "entry", reachedByFramework: true };
        const root = rootOf(roots, file);
        if (root === null) return null;
        // The folder nearest the file decides: src/routes/v1/user.route.js
        // is a router even under a models/ ancestor.
        const dirs = file.slice(root.length).split("/").slice(0, -1).reverse();
        for (const d of dirs) {
          const role = FOLDERS[d.toLowerCase()];
          if (role) return { role, reachedByFramework: false };
        }
        return null;
      },
      // Routes are assembled at runtime from routers, variables and
      // middleware chains; the syntax never settles them, so none are read.
      routes: () => ({ routes: [], gaps: [] }),
    };
  },
};
