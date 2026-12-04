import { fileMessages, type FileFacts } from "@/lib/ai/prompts";

// Retired prompt, kept with the evals and never shipped. It is a constructed
// ablation, not a historical prompt: phase 10 shipped the first explanation
// prompt (v1). v0 is v1's system message, frozen here word for word, minus
// the grounding rules ("use only what is given… never claim two files are
// connected…"). The user message is v1's unchanged, so the comparison isolates
// exactly one change.
export const VERSION = "v0 (v1 without grounding rules)";

function system(framework: string): string {
  return `You explain one file of a ${framework} codebase to a developer reading it for the first time: what it does, and how it fits with the files it imports and the files that import it. Formatting: plain sentences, plus only these three: \`inline code\` for identifiers, "- " bullets, and **bold** for emphasis. No headings, no links, no tables, no italics, no code blocks. Write 120 to 220 words.`;
}

export function explainV0(f: FileFacts, text: string) {
  const [, user] = fileMessages(f, text);
  return [{ role: "system" as const, content: system(f.framework) }, user];
}
