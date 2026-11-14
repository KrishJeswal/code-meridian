// Framework knowledge lives behind this interface and nowhere else in the
// parser. An adapter may only label what the parser already found; it never
// adds files or edges.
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

export type Labeller = (path: string) => FileLabel | null;

export interface FrameworkAdapter {
  id: string;
  // Null when the framework isn't present. Otherwise a labeller bound to this
  // repository, so per-repo facts (where the app lives) are worked out once.
  detect(repo: RepositoryContext): Labeller | null;
}

export const noFrameworkAdapter: FrameworkAdapter = {
  id: "none",
  detect: () => () => null,
};

export function selectAdapter(
  adapters: readonly FrameworkAdapter[],
  repo: RepositoryContext,
): { id: string; label: Labeller } {
  for (const a of adapters) {
    const label = a.detect(repo);
    if (label) return { id: a.id, label };
  }
  return { id: noFrameworkAdapter.id, label: () => null };
}
