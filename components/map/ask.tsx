"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import type { AskEvent } from "@/lib/agent/relay";
import { renderExplanation, type Inline } from "@/lib/ai/render";
import type { Hover, MapModel, Selection } from "@/lib/map/view";

export interface Step {
  id: string;
  name: string;
  args: Record<string, unknown>;
  summary?: string;
}

export interface Turn {
  question: string;
  steps: Step[];
  answer?: string;
  error?: string;
  done: boolean;
}

// The conversation lives here, for as long as the page does; each question
// carries its recent finished turns so a follow-up can resolve "that".
export interface Chat {
  turns: Turn[];
}

export const EMPTY_CHAT: Chat = { turns: [] };

const EXAMPLES = ["Where is authentication handled?", "Which files does everything depend on?", "What are the routes?"];

// One line per lookup, named for what it looked at, not how.
function describe(s: Step): string {
  const a = s.args;
  switch (s.name) {
    case "summary":
      return "Read the repository summary";
    case "search_files":
      return `Searched paths for “${String(a.query ?? "")}”`;
    case "files_by_role":
      return `Listed files with role “${String(a.role ?? "")}”`;
    case "neighbours":
      return `Read the imports of ${String(a.path ?? "")}`;
    case "walk":
      return `Walked ${a.direction === "dependencies" ? "what" : "what depends on"} ${String(a.path ?? "")}${a.direction === "dependencies" ? " needs" : ""}, ${String(a.depth ?? 2)} steps`;
    case "routes":
      return "Read the route table";
    default:
      return s.name;
  }
}

interface Props {
  analysisId: string;
  model: MapModel;
  selection: Selection;
  chat: Chat;
  onChat: (update: (c: Chat) => Chat) => void;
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

function Answer({ text, props, paths }: { text: string; props: Props; paths: ReadonlySet<string> }) {
  const blocks = useMemo(() => renderExplanation(text, paths), [text, paths]);
  return (
    <div className="flex flex-col gap-2 text-xs leading-relaxed">
      {blocks.map((b, i) =>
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
                  <InlineView key={k} inline={inl} props={props} />
                ))}
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

export function AskView(props: Props) {
  const { chat, onChat, selection } = props;
  const [draft, setDraft] = useState("");
  const busy = chat.turns.some((t) => !t.done);
  const paths = useMemo(() => new Set(props.model.files.keys()), [props.model]);
  const selected = selection?.kind === "file" ? selection.path : null;
  const bottom = useRef<HTMLDivElement>(null);

  const update = (fn: (t: Turn) => Turn) =>
    onChat((c) => ({ ...c, turns: c.turns.map((t, i) => (i === c.turns.length - 1 ? fn(t) : t)) }));

  async function ask(question: string) {
    const q = question.trim();
    if (!q || busy) return;
    setDraft("");
    onChat((c) => ({ ...c, turns: [...c.turns, { question: q, steps: [], done: false }] }));
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          analysisId: props.analysisId,
          message: q,
          selected,
          history: chat.turns.flatMap((t) => (t.answer ? [{ question: t.question, answer: t.answer }] : [])),
        }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        update((t) => ({ ...t, error: j.error ?? `The request failed (${res.status}).`, done: true }));
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) !== -1) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          const e = JSON.parse(line) as AskEvent;
          if (e.type === "call") update((t) => ({ ...t, steps: [...t.steps, { id: e.id, name: e.name, args: e.args }] }));
          else if (e.type === "result") update((t) => ({ ...t, steps: t.steps.map((s) => (s.id === e.id && !s.summary ? { ...s, summary: e.summary } : s)) }));
          else if (e.type === "answer") update((t) => ({ ...t, answer: e.text }));
          else if (e.type === "error") update((t) => ({ ...t, error: e.message }));
          else if (e.type === "done") update((t) => ({ ...t, done: true }));
        }
        bottom.current?.scrollIntoView({ block: "end" });
      }
      update((t) => ({ ...t, done: true }));
    } catch (e) {
      update((t) => ({ ...t, error: e instanceof Error ? e.message : String(e), done: true }));
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {chat.turns.length === 0 ? (
          <div className="text-xs text-text-muted">
            <p>Ask about this repository. Every answer is looked up in the import graph; each lookup shows as it happens.</p>
            <ul className="mt-3 flex flex-col gap-2">
              {EXAMPLES.map((q) => (
                <li key={q}>
                  <button type="button" onClick={() => void ask(q)} className="w-full rounded-md border border-border px-3 py-2 text-left text-text hover:border-accent/50 hover:bg-surface-hover">
                    {q}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="flex flex-col gap-5">
          {chat.turns.map((t, i) => (
            <section key={i} className="flex flex-col gap-2">
              <p className="self-end rounded-lg rounded-br-sm bg-surface-hover px-3 py-2 text-xs font-medium">{t.question}</p>
              {t.steps.length > 0 ? (
                <ol className="flex flex-col gap-0.5 border-l border-border-strong pl-2 text-[11px] text-text-muted">
                  {t.steps.map((s) => (
                    <li key={s.id}>
                      <span className="text-text">{describe(s)}</span>
                      {s.summary ? <span> · {s.summary}</span> : <span> …</span>}
                    </li>
                  ))}
                </ol>
              ) : null}
              {t.answer ? <Answer text={t.answer} props={props} paths={paths} /> : null}
              {t.answer && t.steps.length === 0 ? (
                <p className="text-[11px] text-text-muted">No lookups behind this answer: treat it as unverified.</p>
              ) : null}
              {t.error ? <p className="text-[11px] text-text-muted">{t.error}</p> : null}
              {!t.done && !t.answer && !t.error ? <p className="text-[11px] text-text-faint">Working…</p> : null}
            </section>
          ))}
        </div>
        <div ref={bottom} />
      </div>
      <form
        className="shrink-0 border-t border-border p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(draft);
        }}
      >
        {selected ? (
          <p className="mb-1 truncate px-1 text-[11px] text-text-muted">
            Selected: <span className="font-mono">{selected}</span>
          </p>
        ) : null}
        <div className="flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={busy}
            placeholder={busy ? "Looking it up…" : "Ask about this repository"}
            aria-label="Question about this repository"
            className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface-sunken px-2.5 text-xs placeholder:text-text-faint focus:border-accent focus:outline-none"
          />
          <button type="submit" disabled={busy || !draft.trim()} className="h-8 rounded-md bg-accent px-3.5 text-xs font-medium text-accent-contrast hover:brightness-110 disabled:opacity-50">
            Ask
          </button>
        </div>
      </form>
    </div>
  );
}
