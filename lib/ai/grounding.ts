// The invented-path check: set membership, not a model's opinion. Every
// path-shaped token in an explanation must be one of the paths the model was
// shown; anything else was invented.
//
// Path-shaped means one of:
// - a token with a directory separator whose last segment has a file
//   extension: `lib/utils.ts`, `app/(auth)/login/page.tsx`;
// - a bare source-file name, `utils.ts`, which must then be the last segment
//   of some path that was shown.
// Package specifiers (`next/navigation`, `@supabase/supabase-js`) have no
// extension and aren't paths. URLs aren't paths. Product names that end in
// ".js" (Next.js, Node.js) aren't files.

const EXT = "(?:[cm]?[jt]sx?|json|css|scss|sass|less|md|mdx|ya?ml|html|svg|png|jpe?g|txt|prisma|sql|toml|env|graphql|gql)";
const SEG = "[\\w@.~+\\-\\[\\]()$]+";
const WITH_DIR = new RegExp(`(?:\\.{1,2}/)?(?:${SEG}/)+${SEG}\\.${EXT}(?![\\w/])`, "g");
const BARE = /(?<![\w./@-])[a-z0-9_][\w.-]*\.(?:[cm]?[jt]sx?)(?![\w(/])/gi;
const URL = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;
const PRODUCTS = /^(?:next|node|nest|express|vue|react|three|chart|d3|nuxt|ember|backbone|angular|deno|bun|moment|socket|p5|pixi|babylon)\.js$/i;

export interface PathCheck {
  // Every path-shaped token found, deduped, in order of appearance.
  mentioned: string[];
  invented: string[];
  // 1 when nothing was invented, 0 otherwise.
  score: number;
}

// Matches end at the extension, so trailing punctuation is never part of a
// token; only a leading "./" needs dropping.
function normalise(token: string): string {
  return token.replace(/^\.\//, "");
}

export function checkPaths(text: string, shown: Iterable<string>): PathCheck {
  const paths = new Set(shown);
  const basenames = new Set([...paths].map((p) => p.slice(p.lastIndexOf("/") + 1)));
  const clean = text.replace(URL, " ");
  const mentioned: string[] = [];
  const seen = new Set<string>();
  const add = (t: string) => {
    if (!seen.has(t)) {
      seen.add(t);
      mentioned.push(t);
    }
  };

  const covered: [number, number][] = [];
  for (const m of clean.matchAll(WITH_DIR)) {
    add(normalise(m[0]));
    covered.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
  }
  for (const m of clean.matchAll(BARE)) {
    const at = m.index ?? 0;
    if (covered.some(([a, b]) => at >= a && at < b)) continue;
    const token = normalise(m[0]);
    if (PRODUCTS.test(token)) continue;
    add(token);
  }

  const invented = mentioned.filter((t) => (t.includes("/") ? !paths.has(t) : !basenames.has(t)));
  return { mentioned, invented, score: invented.length === 0 ? 1 : 0 };
}
