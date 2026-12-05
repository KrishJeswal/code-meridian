"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import type { ExplainResult, ExplainTarget } from "@/app/(workspace)/actions";
import { renderExplanation, type Inline } from "@/lib/ai/render";
import type { Staleness } from "@/lib/pipeline/staleness";
import type { Hover, MapModel, Selection } from "@/lib/map/view";

export type ExplainState = { status: "pending" } | { status: "done"; result: ExplainResult };

export function explainKey(selection: Selection): string | null {
  if (selection === null) return null;
  return selection.kind === "file" ? `file:${selection.path}` : `folder:${selection.dir}`;
}

export function explainTarget(model: MapModel, selection: Selection): ExplainTarget | null {
  if (selection === null) return null;
  if (selection.kind === "file") return { kind: "file", path: selection.path };
  const folder = model.folders.find((f) => f.dir === selection.dir);
  return folder ? { kind: "folder", label: folder.dir, paths: folder.files } : null;
}

interface Props {
  model: MapModel;
  selection: Selection;
  hover: Hover;
  state: ExplainState | undefined;
  commit: string | null;
  tracing: string;
  rerun: () => Promise<void>;
  onExplain: () => void;
  onSelectFile: (path: string) => void;
  onHover: (hover: Hover) => void;
}

function InlineView({ inline, props }: { inline: Inline; props: Props }): ReactNode {
  switch (inline.kind) {
    case "text":
      return inline.text;
    case "code":
      return <code className="rounded-sm bg-surface-sunken px-1 font-mono text-[11px]">{inline.text}</code>;
    case "bold":
      return (
        <strong className="font-semibold">
          {inline.children.map((c, i) => (
            <InlineView key={i} inline={c} props={props} />
          ))}
        </strong>
      );
    case "path":
      return (
        <button
          type="button"
          onClick={() => props.onSelectFile(inline.path)}
          onMouseEnter={() => props.onHover({ kind: "file", path: inline.path })}
          onMouseLeave={() => props.onHover(null)}
          className="font-mono text-[11px] text-accent hover:underline"
        >
          {inline.path}
        </button>
      );
  }
}

function StaleNotice({ stale, commit, file, rerun }: { stale: Staleness; commit: string | null; file: boolean; rerun: () => Promise<void> }) {
  if (stale.state === "current") return null;
  const at = commit?.slice(0, 7) ?? "the analysed commit";
  const text =
    stale.state === "unknown"
      ? `Couldn't check whether the repository moved on: ${stale.reason}`
      : stale.state === "changed"
        ? `Stale: this file changed after ${at} was analysed (the branch is now at ${stale.head.slice(0, 7)}).`
        : stale.state === "gone"
          ? `Stale: this file is no longer on the branch (now at ${stale.head.slice(0, 7)}).`
          : `The repository has moved past ${at} (now ${stale.head.slice(0, 7)})${file ? "; this file is unchanged" : ""}.`;
  return (
    <div className="mx-3 mt-3 border border-border-strong bg-surface-sunken px-2 py-1.5 text-[11px] leading-snug">
      <p>{text}</p>
      {stale.state !== "unknown" ? (
        <form action={rerun} className="mt-1">
          <button type="submit" className="text-accent hover:underline">
            Re-analyse at the new head
          </button>
        </form>
      ) : null}
    </div>
  );
}

export function ExplanationView(props: Props) {
  const { selection, state, model } = props;
  const paths = useMemo(() => new Set(model.files.keys()), [model]);
  const blocks = useMemo(
    () => (state?.status === "done" && state.result.ok ? renderExplanation(state.result.body, paths) : null),
    [state, paths],
  );

  const footer = <p className="px-3 pt-3 pb-4 text-[11px] text-text-faint">{props.tracing}</p>;

  if (selection === null) {
    return (
      <>
        <p className="px-3 py-4 text-text-muted">Select a file or a folder on the map, then explain it.</p>
        {footer}
      </>
    );
  }

  const what = selection.kind === "file" ? "this file" : "this folder";
  if (!state) {
    return (
      <>
        <div className="px-3 py-4">
          <button type="button" onClick={props.onExplain} className="h-8 rounded-md bg-accent px-3.5 text-xs font-medium text-accent-contrast hover:brightness-110">
            Explain {what}
          </button>
          <p className="mt-2 text-[11px] text-text-muted">
            Written from {selection.kind === "file" ? "its text and every file it imports or is imported by" : "its files and everything pointing in or out of it"}. Nothing else is shown to the model.
          </p>
        </div>
        {footer}
      </>
    );
  }

  if (state.status === "pending") {
    return (
      <>
        <p className="px-3 py-4 text-text-muted">Explaining {what}…</p>
        {footer}
      </>
    );
  }

  const r = state.result;
  if (!r.ok) {
    return (
      <>
        <div className="px-3 py-4">
          <p className="text-text-muted">Couldn&apos;t explain {what}: {r.error}</p>
          <button type="button" onClick={props.onExplain} className="mt-2 text-[11px] text-accent hover:underline">
            Try again
          </button>
        </div>
        {footer}
      </>
    );
  }

  return (
    <>
      <StaleNotice stale={r.stale} commit={props.commit} file={selection.kind === "file"} rerun={props.rerun} />
      <div className="flex flex-col gap-2 px-3 pt-3 text-xs leading-relaxed">
        {blocks?.map((b, i) =>
          b.kind === "paragraph" ? (
            <p key={i}>
              {b.inlines.map((inl, j) => (
                <InlineView key={j} inline={inl} props={props} />
              ))}
            </p>
          ) : (
            <ul key={i} className="flex list-disc flex-col gap-1 pl-4">
              {b.items.map((item, j) => (
                <li key={j}>
                  {item.map((inl, k) => (
                    <Fragment key={k}>
                      <InlineView inline={inl} props={props} />
                    </Fragment>
                  ))}
                </li>
              ))}
            </ul>
          ),
        )}
      </div>
      {r.invented.length > 0 ? (
        <p className="mx-3 mt-3 border border-border-strong px-2 py-1.5 text-[11px] leading-snug text-text-muted">
          Mentions {r.invented.length === 1 ? "a path" : "paths"} it wasn&apos;t shown, so not checked against the repository:{" "}
          <span className="font-mono text-text">{r.invented.join(", ")}</span>
        </p>
      ) : null}
      <p className="px-3 pt-3 text-[11px] text-text-faint">
        <span className="font-mono">{r.model}</span> · {r.cached ? "from the cache" : "generated now"}
      </p>
      {footer}
    </>
  );
}
