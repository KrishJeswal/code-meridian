// The prompt permits exactly three kinds of formatting: inline code, "- "
// bullets and **bold**. This turns a model's text into blocks of those and
// plain text, so nothing reaches the screen as a literal backtick, asterisk
// or hash: anything outside the three is reduced to its text. Repository
// paths in the prose become links, but only paths that really exist.

export type Inline =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "bold"; children: Inline[] }
  | { kind: "path"; path: string };

export type Block = { kind: "paragraph"; inlines: Inline[] } | { kind: "list"; items: Inline[][] };

const BULLET = /^\s*(?:[-*+•]|\d+[.)])\s+/;
const HEADING = /^\s{0,3}#{1,6}\s+/;
const FENCE = /^\s*```/;

// Characters a path can contain; trailing punctuation is trimmed off a match.
const PATHISH = /[\w@~.\-/[\]()+$]+/g;

function linkPaths(text: string, paths: ReadonlySet<string>): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of text.matchAll(PATHISH)) {
    let candidate = m[0];
    while (candidate.length > 0 && !paths.has(candidate) && /[.,;:)\]]$/.test(candidate)) candidate = candidate.slice(0, -1);
    const leading = candidate.startsWith("./") ? candidate.slice(2) : candidate;
    const found = paths.has(candidate) ? candidate : paths.has(leading) ? leading : null;
    if (!found || !candidate.includes("/") && !candidate.includes(".")) continue;
    const start = m.index ?? 0;
    if (start > last) out.push({ kind: "text", text: text.slice(last, start) });
    out.push({ kind: "path", path: found });
    last = start + candidate.length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

// Stray markers (an unmatched backtick, single-asterisk italics, underscores
// for emphasis) are dropped rather than shown.
function cleanText(text: string): string {
  return text.replace(/`/g, "").replace(/(^|[^\w*])\*(?!\s)([^*]+?)\*(?!\w)/g, "$1$2").replace(/\*+/g, "").replace(/(^|\s)_([^_]+)_(?=\s|$|[.,;:])/g, "$1$2");
}

function inlines(line: string, paths: ReadonlySet<string>): Inline[] {
  const out: Inline[] = [];
  // Code spans first: their contents are never reinterpreted.
  const parts = line.split(/(`[^`]+`)/g);
  for (const part of parts) {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      const code = part.slice(1, -1);
      const bare = code.startsWith("./") ? code.slice(2) : code;
      if (paths.has(code)) out.push({ kind: "path", path: code });
      else if (paths.has(bare)) out.push({ kind: "path", path: bare });
      else out.push({ kind: "code", text: code });
      continue;
    }
    const boldParts = part.split(/(\*\*[^*]+?\*\*|__[^_]+?__)/g);
    for (const b of boldParts) {
      if ((b.startsWith("**") && b.endsWith("**") && b.length > 4) || (b.startsWith("__") && b.endsWith("__") && b.length > 4)) {
        out.push({ kind: "bold", children: linkPaths(cleanText(b.slice(2, -2)), paths) });
      } else if (b) {
        out.push(...linkPaths(cleanText(b), paths));
      }
    }
  }
  return out.filter((i) => i.kind !== "text" || i.text.length > 0);
}

export function renderExplanation(text: string, paths: ReadonlySet<string>): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  let list: Inline[][] | null = null;
  const flushPara = () => {
    if (para.length) blocks.push({ kind: "paragraph", inlines: inlines(para.join(" "), paths) });
    para = [];
  };
  const flushList = () => {
    if (list?.length) blocks.push({ kind: "list", items: list });
    list = null;
  };

  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    if (FENCE.test(raw)) continue;
    // A heading the model wasn't supposed to write becomes an ordinary line.
    const line = raw.replace(HEADING, "");
    if (line.trim() === "") {
      flushPara();
      flushList();
      continue;
    }
    if (BULLET.test(line)) {
      flushPara();
      list ??= [];
      list.push(inlines(line.replace(BULLET, ""), paths));
      continue;
    }
    if (list && /^\s{2,}\S/.test(raw)) {
      const lastItem = list[list.length - 1];
      lastItem.push({ kind: "text", text: " " }, ...inlines(line.trim(), paths));
      continue;
    }
    flushList();
    para.push(line.trim());
  }
  flushPara();
  flushList();
  return blocks;
}

// Every character the reader sees, for checking that no marker survived.
export function visibleText(blocks: Block[]): string {
  const of = (i: Inline): string => (i.kind === "bold" ? i.children.map(of).join("") : i.kind === "path" ? i.path : i.text);
  return blocks.map((b) => (b.kind === "paragraph" ? b.inlines.map(of).join("") : b.items.map((it) => it.map(of).join("")).join("\n"))).join("\n\n");
}
