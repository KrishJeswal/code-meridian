import path from "node:path";
import { Project, ts } from "ts-morph";
import { selectAdapter, type FrameworkAdapter, type SourceFile } from "./adapter";
import {
  SCHEMA_VERSION,
  type Coverage,
  type FileRecord,
  type ImportRecord,
  type ParseResult,
  type Reason,
  type SkipReason,
} from "./contract";
import { dedupeEdges, fanCounts, type ResolvedImport } from "./graph";
import { extractExports, type Exports } from "./exports";
import { extractImports } from "./imports";
import { Resolver } from "./resolve";
import { walkRepository, type WalkResult, type WalkedFile } from "./walk";

// The adapters are passed in, in detection order, so the parser core names
// no framework. The list lives in parser/adapters.
export interface ParseOptions {
  adapters: readonly FrameworkAdapter[];
}

const EXAMPLES_PER_REASON = 10;

function syntaxError(program: ts.Program, sf: ts.SourceFile): string | null {
  const [d] = program.getSyntacticDiagnostics(sf);
  if (!d) return null;
  const line = d.start === undefined ? "?" : sf.getLineAndCharacterOfPosition(d.start).line + 1;
  return `line ${line}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`;
}

// Selection and parsing are separate calls so a caller reporting progress can
// say how many files were selected before the slow, synchronous part starts.
export interface Selection {
  root: string;
  walk: WalkResult;
}

export function selectFiles(rootPath: string): Selection {
  const root = path.resolve(rootPath);
  return { root, walk: walkRepository(root) };
}

export function parseRepository(rootPath: string, options: ParseOptions): ParseResult {
  return parseSelection(selectFiles(rootPath), options);
}

export function parseSelection({ root, walk }: Selection, options: ParseOptions): ParseResult {
  const filePaths = walk.files.map((f) => f.path);
  const adapter = selectAdapter(options.adapters, {
    root,
    files: filePaths,
    packageJsonPaths: walk.packageJsonPaths,
  });
  const resolver = new Resolver({
    root,
    filePaths,
    configPaths: walk.configPaths,
    packageJsonPaths: walk.packageJsonPaths,
  });

  // Parse-only program: no resolution, no lib files. Its only job is to
  // report syntax errors; resolution is done separately and per import.
  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    skipFileDependencyResolution: true,
    skipLoadingLibFiles: true,
    compilerOptions: { allowJs: true, noResolve: true, noLib: true, jsx: ts.JsxEmit.Preserve },
  });
  const sources = new Map<WalkedFile, ts.SourceFile>();
  for (const f of walk.files) {
    if (f.text !== null)
      sources.set(f, project.createSourceFile(f.absPath, f.text, { overwrite: true }).compilerNode);
  }
  const program = project.getProgram().compilerObject;

  const exportsOf = new Map<WalkedFile, Exports>();
  const skips = new Map<WalkedFile, { reason: SkipReason; detail: string }>();
  for (const f of walk.files) {
    if (f.skipReason) skips.set(f, { reason: f.skipReason, detail: f.skipDetail ?? "" });
  }
  const imports: ImportRecord[] = [];
  for (const [f, sf] of sources) {
    const err = syntaxError(program, sf);
    if (err) {
      skips.set(f, { reason: "syntax-error", detail: err });
      continue;
    }
    exportsOf.set(f, extractExports(sf));
    for (const raw of extractImports(sf)) {
      const base = { source: f.path, line: raw.line, specifier: raw.specifier, kind: raw.kind, typeOnly: raw.typeOnly };
      // require() resolves exactly as an import does; only the reason for a
      // non-literal argument differs.
      if (raw.specifier === null) {
        const reason = raw.kind === "require" ? "non-literal-require" : "non-literal-dynamic-import";
        imports.push({ ...base, status: "unresolved", target: null, reason, detail: raw.expression });
      } else {
        imports.push({ ...base, ...resolver.resolve(raw.specifier, f.absPath) });
      }
    }
  }

  const resolved: ResolvedImport[] = [];
  for (const i of imports) {
    if (i.status === "resolved" && i.target !== null)
      resolved.push({ source: i.source, target: i.target, kind: i.kind, typeOnly: i.typeOnly });
  }
  const edges = dedupeEdges(resolved);
  const fans = fanCounts(filePaths, edges);

  const parsedSources: SourceFile[] = walk.files.map((f) => ({
    path: f.path,
    source: skips.has(f) ? null : (sources.get(f) ?? null),
  }));
  const { routes, gaps: routeGaps } = adapter.routes(parsedSources);

  const files: FileRecord[] = parsedSources.map((sf, k) => {
    const f = walk.files[k];
    const skip = skips.get(f);
    const fan = fans.get(f.path) ?? { fanIn: 0, fanOut: 0 };
    const label = adapter.label(sf);
    return {
      path: f.path,
      module: f.module,
      parsed: !skip,
      skipReason: skip?.reason ?? null,
      skipDetail: skip?.detail ?? null,
      sizeBytes: f.sizeBytes,
      lines: f.lines,
      sha256: f.sha256,
      role: label?.role ?? null,
      reachedByFramework: label?.reachedByFramework ?? false,
      fanIn: fan.fanIn,
      fanOut: fan.fanOut,
      exports: skip ? null : (exportsOf.get(f)?.names ?? null),
      exportsIncomplete: skip ? null : (exportsOf.get(f)?.incomplete ?? null),
    };
  });

  return {
    schemaVersion: SCHEMA_VERSION,
    root,
    generatedAt: new Date().toISOString(),
    typescriptVersion: ts.version,
    adapter: adapter.id,
    configs: resolver.configs,
    excludedPaths: walk.excludedPaths,
    files,
    imports,
    edges,
    routes,
    routeGaps,
    coverage: summarise(files, imports),
  };
}

function summarise(files: readonly FileRecord[], imports: readonly ImportRecord[]): Coverage {
  const skippedByReason: Coverage["files"]["skippedByReason"] = {};
  for (const f of files) {
    if (f.skipReason) skippedByReason[f.skipReason] = (skippedByReason[f.skipReason] ?? 0) + 1;
  }
  const skipped = files.filter((f) => !f.parsed).length;

  const byStatus: Coverage["imports"]["byStatus"] = { resolved: 0, external: 0, excluded: 0, unresolved: 0 };
  const byKind: Coverage["imports"]["byKind"] = {
    import: { found: 0, resolved: 0 },
    reexport: { found: 0, resolved: 0 },
    dynamic: { found: 0, resolved: 0 },
    require: { found: 0, resolved: 0 },
  };
  const reasons = new Map<Reason, Coverage["imports"]["byReason"][number]>();
  for (const i of imports) {
    byStatus[i.status]++;
    byKind[i.kind].found++;
    if (i.status === "resolved") byKind[i.kind].resolved++;
    if (i.reason) {
      const r = reasons.get(i.reason) ?? { status: i.status, reason: i.reason, count: 0, examples: [] };
      r.count++;
      if (r.examples.length < EXAMPLES_PER_REASON) r.examples.push(i);
      reasons.set(i.reason, r);
    }
  }

  return {
    files: { found: files.length, parsed: files.length - skipped, skipped, skippedByReason },
    imports: {
      total: imports.length,
      byStatus,
      byKind,
      byReason: [...reasons.values()].sort((a, b) => b.count - a.count),
    },
  };
}

export type { ParseResult } from "./contract";
