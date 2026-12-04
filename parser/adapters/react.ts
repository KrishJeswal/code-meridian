import { readFileSync } from "node:fs";
import path from "node:path";
import type { FrameworkAdapter } from "../adapter";
import { REACT_ROLES, declares, projectRoots, reactLabel, readPackageJson } from "./shared";

export const REACT_ADAPTER_ROLES = ["entry", ...REACT_ROLES] as const;

const MODULE_SCRIPT = /<script\b[^>]*\btype=["']module["'][^>]*>/gi;
const SRC = /\bsrc=["']([^"']+)["']/i;

// Vite loads the module scripts index.html names; nothing imports them.
function viteEntries(absRoot: string, root: string): string[] {
  let html: string;
  try {
    html = readFileSync(path.join(absRoot, "index.html"), "utf8");
  } catch {
    return [];
  }
  return [...html.matchAll(MODULE_SCRIPT)].flatMap((m) => {
    const src = SRC.exec(m[0])?.[1];
    // Only paths inside the project; a URL or a bare name isn't a file here.
    if (!src || /^[a-z]+:/i.test(src) || src.startsWith("//")) return [];
    return [root + path.posix.normalize(src.replace(/^\.?\//, ""))];
  });
}

// Create React App's react-scripts starts from src/index.
function craEntries(files: ReadonlySet<string>, absRoot: string, root: string): string[] {
  if (!declares(readPackageJson(path.join(absRoot, "package.json")), "react-scripts")) return [];
  return ["js", "jsx", "ts", "tsx"].map((ext) => `${root}src/index.${ext}`).filter((f) => files.has(f));
}

export const reactAdapter: FrameworkAdapter = {
  id: "react",
  detect(repo) {
    const roots = projectRoots(repo, "react");
    if (roots.length === 0) return null;
    const files = new Set(repo.files);
    const entries = new Set(
      roots.flatMap((root) => {
        const absRoot = path.join(repo.root, root);
        return [...viteEntries(absRoot, root), ...craEntries(files, absRoot, root)].filter((f) => files.has(f));
      }),
    );
    return {
      label: ({ path: file }) => (entries.has(file) ? { role: "entry", reachedByFramework: true } : reactLabel(file)),
      routes: () => ({ routes: [], gaps: [] }),
    };
  },
};
