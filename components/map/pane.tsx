"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { INSIGHT_TEXT, insights, type Cycle } from "@/lib/map/insights";
import { DEFAULT_DEPTH, reach, type Direction } from "@/lib/map/reach";
import {
  fileDetail,
  folderDetail,
  repoSummary,
  type Neighbour,
  type Ranked,
} from "@/lib/map/summary";
import { formatShare, type CoverageSummary } from "@/lib/map/coverage";
import { gapGroups, type MapRoute, type MapRouteGap } from "@/lib/map/routes";
import type { Hover, MapModel, Selection } from "@/lib/map/view";
import { FRAMEWORK_NAMES, NO_ROUTES, roleLabel } from "@/lib/taxonomy";
import { AskView, type Chat } from "./ask";
import { ExplanationView, explainKey, type ExplainState } from "./explanation";

export type Tab = "structure" | "explanation";

export interface RepoInfo {
  analysisId: string;
  // What tracing is doing, shown so an absent key never looks like a
  // working setup with no traffic.
  tracing: string;
  classifyNote: string | null;
  name: string;
  commit: string | null;
  adapter: string;
  importsTotal: number;
  importsResolved: number;
  // Replaces this analysis in place, from the commit at the head of the
  // default branch now.
  rerun: () => Promise<void>;
}


const fmt = (n: number): string => n.toLocaleString("en-US");
const nFiles = (n: number): string => `${fmt(n)} ${n === 1 ? "file" : "files"}`;

interface PaneProps {
  model: MapModel;
  repo: RepoInfo;
  routes: MapRoute[];
  routeGaps: MapRouteGap[];
  coverage: CoverageSummary;
  explanations: ReadonlyMap<string, ExplainState>;
  onExplain: () => void;
  // Ask replaces the whole pane; leaving it returns to whatever is selected.
  asking: boolean;
  onAsking: (asking: boolean) => void;
  chat: Chat;
  onChat: (update: (c: Chat) => Chat) => void;
  selection: Selection;
  hover: Hover;
  tab: Tab;
  onTab: (tab: Tab) => void;
  insightsOpen: boolean;
  onInsights: (open: boolean) => void;
  onSelectFile: (path: string) => void;
  onHover: (hover: Hover) => void;
}

export function Pane(props: PaneProps) {
  const { tab, onTab, asking, onAsking } = props;
  const askToggle = (
    <button
      type="button"
      aria-pressed={asking}
      onClick={() => onAsking(!asking)}
      className={`ml-auto h-7 shrink-0 whitespace-nowrap rounded-md border px-2.5 text-[11px] font-medium ${asking ? "border-border-strong text-text-muted hover:text-text" : "border-accent/40 bg-accent/10 text-accent hover:bg-accent/20"}`}
    >
      {asking ? "Close Ask" : "Ask"}
    </button>
  );
  if (asking) {
    return (
      <aside aria-label="Ask" className="flex min-h-0 flex-col border-l border-border bg-surface-raised">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
          <span className="min-w-0 truncate text-xs font-medium">Ask about <span className="font-mono">{props.repo.name}</span></span>
          {askToggle}
        </div>
        <AskView
          analysisId={props.repo.analysisId}
          model={props.model}
          selection={props.selection}
          chat={props.chat}
          onChat={props.onChat}
          onSelectFile={props.onSelectFile}
          onHover={props.onHover}
        />
      </aside>
    );
  }
  return (
    <aside aria-label="Details" className="flex min-h-0 flex-col border-l border-border bg-surface-raised">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-3">
      <div role="tablist" aria-label="Detail view" className="flex rounded-md border border-border bg-surface-sunken p-0.5">
        {(["structure", "explanation"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => onTab(t)}
            className={`h-6 rounded-[5px] px-2.5 text-xs ${
              tab === t ? "bg-surface-hover font-medium text-text shadow-[0_1px_0_rgba(255,255,255,0.04)_inset]" : "text-text-muted hover:text-text"
            }`}
          >
            {t === "structure" ? "Structure" : "Explanation"}
          </button>
        ))}
      </div>
        {askToggle}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto">
        {tab === "structure" ? (
          <Structure {...props} />
        ) : (
          <ExplanationView
            model={props.model}
            selection={props.selection}
            hover={props.hover}
            state={(() => {
              const k = explainKey(props.selection);
              return k ? props.explanations.get(k) : undefined;
            })()}
            commit={props.repo.commit}
            tracing={props.repo.tracing}
            rerun={props.repo.rerun}
            onExplain={props.onExplain}
            onSelectFile={props.onSelectFile}
            onHover={props.onHover}
          />
        )}
      </div>
    </aside>
  );
}

function Structure(props: PaneProps) {
  const { selection } = props;
  // Keyed by path so a walk opened on one file doesn't carry to the next.
  if (selection?.kind === "file") return <FileView key={selection.path} {...props} path={selection.path} />;
  if (selection?.kind === "folder") return <FolderView {...props} dir={selection.dir} />;
  return <RepoView {...props} />;
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 px-3 py-3">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-text-muted">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, count, children }: { title: string; count?: string; children: ReactNode }) {
  return (
    <section className="border-t border-border py-2">
      <h3 className="flex items-baseline justify-between px-3 pb-1 text-[11px] text-text-muted">
        <span>{title}</span>
        {count ? <span className="font-mono">{count}</span> : null}
      </h3>
      {children}
    </section>
  );
}

function isHighlighted(model: MapModel, hover: Hover, path: string): boolean {
  if (hover === null) return false;
  if (hover.kind === "file") return hover.path === path;
  return model.folderOf.get(path) === hover.dir;
}

function PathList({
  items,
  props,
  empty,
}: {
  items: { path: string; right?: string; note?: string }[];
  props: PaneProps;
  empty: string;
}) {
  if (items.length === 0) return <p className="px-3 py-1 text-text-faint">{empty}</p>;
  return (
    <ul>
      {items.map((item) => {
        const slash = item.path.lastIndexOf("/");
        const dir = slash === -1 ? "" : item.path.slice(0, slash + 1);
        const name = item.path.slice(slash + 1);
        const lit = isHighlighted(props.model, props.hover, item.path);
        return (
          <li key={item.path}>
            <button
              type="button"
              onClick={() => props.onSelectFile(item.path)}
              onMouseEnter={() => props.onHover({ kind: "file", path: item.path })}
              onMouseLeave={() => props.onHover(null)}
              title={item.path}
              className={`flex h-6 w-full items-center gap-2 px-3 text-left font-mono text-xs ${
                lit ? "bg-accent/10" : "hover:bg-surface-hover"
              }`}
            >
              {/* The directory gives way before the file name does. */}
              <span className="flex min-w-0 flex-1">
                <span className="min-w-0 truncate text-text-muted">{dir}</span>
                <span className="max-w-full shrink-0 truncate">{name}</span>
              </span>
              {item.note ? <span className="text-[11px] text-text-faint">{item.note}</span> : null}
              {item.right ? <span className="text-[11px] text-text-muted">{item.right}</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function RouteRows({ routes, props }: { routes: MapRoute[]; props: PaneProps }) {
  return (
    <ul>
      {routes.map((r) => {
        const lit = isHighlighted(props.model, props.hover, r.file);
        return (
          <li key={`${r.method} ${r.path} ${r.file}`}>
            <button
              type="button"
              onClick={() => props.onSelectFile(r.file)}
              onMouseEnter={() => props.onHover({ kind: "file", path: r.file })}
              onMouseLeave={() => props.onHover(null)}
              title={`${r.method} ${r.path}\n${r.file}:${r.line}`}
              className={`flex min-h-6 w-full items-baseline gap-2 px-3 py-1 text-left font-mono text-xs ${
                lit ? "bg-accent/10" : "hover:bg-surface-hover"
              }`}
            >
              <span className="w-14 shrink-0 text-[11px] text-text-muted">{r.method}</span>
              {/* Wraps instead of truncating, at slashes: the tail of a path
                  is often the part that tells two routes apart. */}
              <span className="min-w-0 flex-1 break-words">
                {r.path.split("/").map((seg, i) => (
                  <Fragment key={i}>
                    {i > 0 ? "/" : null}
                    {i > 0 ? <wbr /> : null}
                    {seg}
                  </Fragment>
                ))}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// Exact or absent: a declaration whose method or full path the syntax
// doesn't settle is counted here with its reason, never shown as a route.
function RoutesSection(props: PaneProps) {
  const { routes, routeGaps, repo } = props;
  const groups = useMemo(() => gapGroups(routeGaps), [routeGaps]);
  return (
    <Section title="Routes" count={fmt(routes.length)}>
      {NO_ROUTES[repo.adapter] ? (
        <p className="px-3 py-1 text-text-faint">{NO_ROUTES[repo.adapter]}</p>
      ) : routes.length === 0 ? (
        <p className="px-3 py-1 text-text-faint">None could be read exactly.</p>
      ) : (
        <div className="max-h-[220px] overflow-y-auto">
          <RouteRows routes={routes} props={props} />
        </div>
      )}
      {groups.length > 0 ? (
        <div className="px-3 pt-1.5 text-[11px] text-text-muted">
          {fmt(routeGaps.length)} not shown: the syntax doesn&apos;t settle the method or full path.
          <ul className="text-text-faint">
            {groups.map((g) => (
              <li key={g.reason}>
                <span className="font-mono">{fmt(g.count)}</span> {g.detail}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Section>
  );
}

function FileRoutes(props: PaneProps & { path: string }) {
  const own = props.routes.filter((r) => r.file === props.path);
  const gaps = props.routeGaps.filter((g) => g.file === props.path);
  if (own.length === 0 && gaps.length === 0) return null;
  return (
    <Section title="Routes" count={fmt(own.length)}>
      <RouteRows routes={own} props={props} />
      {gaps.map((g) => (
        <p key={`${g.line} ${g.reason}`} className="px-3 py-0.5 text-[11px] text-text-faint">
          Line {g.line}: not shown, {g.detail}.
        </p>
      ))}
    </Section>
  );
}

function rankedItems(list: Ranked[], unit: string) {
  return list.map((r) => ({ path: r.path, right: `${fmt(r.count)} ${unit}` }));
}

function RepoView(props: PaneProps) {
  const { model, repo } = props;
  const files = useMemo(() => [...model.files.values()], [model]);
  const s = useMemo(() => repoSummary(files), [files]);
  return (
    <>
      <div className="flex items-baseline gap-2 px-3 pt-3">
        <h2 className="min-w-0 truncate font-mono text-[15px] font-semibold tracking-[-0.01em]">{repo.name}</h2>
        <form action={repo.rerun} className="ml-auto shrink-0">
          <button type="submit" className="text-[11px] text-text-muted hover:text-accent">
            Re-run
          </button>
        </form>
      </div>
      <Facts
        rows={[
          ["Commit", <span key="c" className="font-mono">{repo.commit?.slice(0, 7)}</span>],
          ["Framework", FRAMEWORK_NAMES[repo.adapter] ?? repo.adapter],
          ["Files", fmt(files.length)],
          ["Imports", `${fmt(repo.importsTotal)}, ${fmt(repo.importsResolved)} to repository files`],
          [
            "Resolved",
            // Always shown, banner or not. With nothing pointing into the
            // repository there is no figure: 0 of 0 is not 100%.
            props.coverage.resolved + props.coverage.unresolved === 0 ? (
              <span key="cv" className="text-text-muted">No imports into this repository were found</span>
            ) : (
              <span key="cv">
                <span className="font-mono">{formatShare(props.coverage.share)}</span>{" "}
                <span className="text-text-muted">
                  of imports into this repository ({fmt(props.coverage.resolved)} of {fmt(props.coverage.resolved + props.coverage.unresolved)})
                </span>
              </span>
            ),
          ],
          ["Unidentified", `${nFiles(s.unclassified)} neither a convention nor the model identified`],
          ...(repo.classifyNote ? [["Model labels", <span key="cn" className="text-text-muted">{repo.classifyNote}</span>] as [string, ReactNode]] : []),
        ]}
      />
      <RoutesSection {...props} />
      <Section title="Most imported" count={`${s.mostImported.length} of ${fmt(s.importedCount)}`}>
        <PathList items={rankedItems(s.mostImported, "in")} props={props} empty="Nothing in this repository imports another file." />
      </Section>
      <Section title="Imported by nothing: start reading here" count={`${s.unimported.length} of ${fmt(s.unimportedCount)}`}>
        <PathList items={rankedItems(s.unimported, "out")} props={props} empty="Every parsed file is imported by another." />
      </Section>
      <InsightsPanel {...props} />
    </>
  );
}

// Collapsed until asked for, and last in the pane: this explains a codebase,
// it doesn't grade one. Unimported files lead because they're where reading
// starts; cycles and long files read closer to a verdict, so they go last.
function InsightsPanel(props: PaneProps) {
  const { model, insightsOpen, onInsights } = props;
  const found = useMemo(() => insights([...model.files.values()], model.edges), [model]);
  const total = found.unimported.length + found.hubs.length + found.cycles.length + found.long.length;
  return (
    <section className="border-t border-border">
      <button
        type="button"
        aria-expanded={insightsOpen}
        onClick={() => onInsights(!insightsOpen)}
        className="flex h-8 w-full items-center gap-2 px-3 text-left text-[11px] text-text-muted hover:text-text"
      >
        <span aria-hidden className="w-2 font-mono">{insightsOpen ? "−" : "+"}</span>
        <span className="flex-1">Insights</span>
        <span className="font-mono">{fmt(total)}</span>
      </button>
      {insightsOpen ? (
        <>
          <InsightGroup title="Imported by nothing" text={INSIGHT_TEXT.unimported} count={found.unimported.length}>
            <PathList items={found.unimported.map((f) => ({ path: f.path, right: `${fmt(f.fanOut)} out` }))} props={props} empty="None." />
          </InsightGroup>
          <InsightGroup title={`Imported by more than ${fmt(found.hubFence)}`} text={INSIGHT_TEXT.hubs} count={found.hubs.length}>
            <PathList items={found.hubs.map((f) => ({ path: f.path, right: `${fmt(f.fanIn)} in` }))} props={props} empty="None." />
          </InsightGroup>
          <InsightGroup title="Import cycles" text={INSIGHT_TEXT.cycles} count={found.cycles.length}>
            {found.cycles.length === 0 ? <p className="px-3 py-1 text-text-faint">None.</p> : null}
            {found.cycles.map((c) => (
              <CycleView key={c.members[0]} cycle={c} props={props} />
            ))}
          </InsightGroup>
          <InsightGroup title="Long files" text={INSIGHT_TEXT.long} count={found.long.length}>
            <PathList items={found.long.map((f) => ({ path: f.path, right: `${fmt(f.lines ?? 0)} lines` }))} props={props} empty="None." />
          </InsightGroup>
        </>
      ) : null}
    </section>
  );
}

function InsightGroup({ title, text, count, children }: { title: string; text: string; count: number; children: ReactNode }) {
  return (
    <section className="border-t border-border py-2">
      <h3 className="flex items-baseline justify-between px-3 text-[11px] text-text-muted">
        <span>{title}</span>
        <span className="font-mono">{fmt(count)}</span>
      </h3>
      <p className="px-3 pb-1 text-[11px] text-text-faint">{text}</p>
      {children}
    </section>
  );
}

function CycleView({ cycle, props }: { cycle: Cycle; props: PaneProps }) {
  const first = cycle.loop[0].path;
  return (
    <div className="py-1">
      <PathList
        items={cycle.loop.map((step, k) => ({
          path: step.path,
          note: step.typeOnly ? "type" : undefined,
          right: k === cycle.loop.length - 1 ? `→ ${first.slice(first.lastIndexOf("/") + 1)}` : "↓",
        }))}
        props={props}
        empty=""
      />
      {cycle.members.length > cycle.loop.length ? (
        <p className="px-3 text-[11px] text-text-faint">
          {fmt(cycle.members.length)} files reach each other; this is the shortest loop through the first.
        </p>
      ) : null}
    </div>
  );
}

function neighbourItems(list: Neighbour[]) {
  return list.map((n) => ({ path: n.path, note: n.typeOnly ? "type" : undefined }));
}

function FileView(props: PaneProps & { path: string }) {
  const detail = useMemo(() => fileDetail(props.model, props.path), [props.model, props.path]);
  if (!detail) return <p className="px-3 py-4 text-text-muted">This file isn&apos;t in the analysis.</p>;
  const { file, imports, importedBy } = detail;
  return (
    <>
      <h2 className="px-3 pt-3 font-mono text-xs font-medium break-all">{file.path}</h2>
      <Facts
        rows={[
          ["Kind", roleLabel(props.repo.adapter, file.role, file.roleSource)],
          ["Length", file.lines === null ? "Not text" : `${fmt(file.lines)} lines`],
          ...(file.parsed ? [] : [["Parsed", `No: ${file.skipReason ?? "skipped"}`] as [string, ReactNode]]),
          ["Imports", nFiles(imports.length)],
          ["Imported by", nFiles(importedBy.length)],
        ]}
      />
      <FileRoutes {...props} path={file.path} />
      <Walks {...props} path={file.path} />
      <Section title="Imports" count={fmt(imports.length)}>
        <PathList items={neighbourItems(imports)} props={props} empty="Imports no files in this repository." />
      </Section>
      <Section title="Imported by" count={fmt(importedBy.length)}>
        <PathList items={neighbourItems(importedBy)} props={props} empty="Nothing in this repository imports it." />
      </Section>
    </>
  );
}

function FolderView(props: PaneProps & { dir: string }) {
  const detail = useMemo(() => folderDetail(props.model, props.dir), [props.model, props.dir]);
  if (!detail) return <p className="px-3 py-4 text-text-muted">This folder isn&apos;t on the map.</p>;
  return (
    <>
      <h2 className="px-3 pt-3 font-mono text-xs font-medium break-all">{detail.dir === "." ? "./" : `${detail.dir}/`}</h2>
      <Facts
        rows={[
          ["Files", fmt(detail.fileCount)],
          ["Imported by", `${nFiles(detail.fanIn)} outside it`],
          ["Imports", `${nFiles(detail.fanOut)} outside it`],
        ]}
      />
      <Section title="Kinds of file">
        <ul>
          {detail.kinds.map((k) => (
            <li key={k.kind} className="flex h-6 items-center gap-2 px-3">
              <span aria-hidden className="size-2 shrink-0 rounded-full bg-text-faint" />
              <span className="flex-1">{k.kind}</span>
              <span className="font-mono text-xs text-text-muted">{fmt(k.count)}</span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

const WALKS: { direction: Direction; label: string; level: string; empty: string }[] = [
  { direction: "dependents", label: "Blast radius", level: "importing it", empty: "Nothing in this repository depends on it." },
  { direction: "dependencies", label: "Dependency chain", level: "it needs", empty: "It needs no files in this repository." },
];

// Arithmetic over the edge list already in the browser: no spinner, no
// request. Two levels by default; deeper is one click per level, because a
// few levels further usually returns most of the repository.
function Walks(props: PaneProps & { path: string }) {
  const { model, path } = props;
  const [walk, setWalk] = useState<{ direction: Direction; depth: number } | null>(null);
  const result = useMemo(
    () => (walk === null ? null : reach(model.edges, path, walk.direction, walk.depth)),
    [model, path, walk],
  );
  const active = WALKS.find((w) => w.direction === walk?.direction);
  const found = result?.levels.reduce((n, l) => n + l.length, 0) ?? 0;

  return (
    <>
      <div className="flex gap-2 px-3 pb-3">
        {WALKS.map((w) => {
          const on = walk?.direction === w.direction;
          return (
            <button
              key={w.direction}
              type="button"
              aria-pressed={on}
              onClick={() => setWalk(on ? null : { direction: w.direction, depth: DEFAULT_DEPTH })}
              className={`h-6 rounded-md border px-2 text-xs ${
                on ? "border-accent bg-accent/12 text-accent" : "border-border-strong hover:bg-surface-sunken"
              }`}
            >
              {w.label}
            </button>
          );
        })}
      </div>
      {walk && result && active ? (
        <Section title={`${active.label}, ${walk.depth} ${walk.depth === 1 ? "level" : "levels"}`} count={fmt(found)}>
          {result.levels.length === 0 ? <p className="px-3 py-1 text-text-faint">{active.empty}</p> : null}
          {result.levels.map((level, d) => (
            <div key={d}>
              <h4 className="px-3 pt-1 text-[11px] text-text-faint">
                {d === 0 ? `Directly ${active.level}` : `${d + 1} steps away`}: {fmt(level.length)}
              </h4>
              <PathList items={level.map((p) => ({ path: p }))} props={props} empty="" />
            </div>
          ))}
          {result.more ? (
            <button
              type="button"
              onClick={() => setWalk({ direction: walk.direction, depth: walk.depth + 1 })}
              className="mx-3 mt-1 h-6 rounded-md border border-border-strong px-2 text-xs hover:bg-surface-hover"
            >
              One level deeper
            </button>
          ) : result.levels.length > 0 ? (
            <p className="px-3 pt-1 text-[11px] text-text-faint">Nothing further.</p>
          ) : null}
        </Section>
      ) : null}
    </>
  );
}
