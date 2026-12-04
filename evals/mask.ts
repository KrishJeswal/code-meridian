// For the masked role run: the parts of a path that spell the answer are
// hidden. The filename stem becomes "file" (users.service.ts -> file.ts) and
// any folder named after a role becomes "dir" (src/models/ -> src/dir/).
// Everything else, exports and neighbours included, is left as evidence.
const LABEL_FOLDERS = /^(services?|models?|hooks?|components?|configs?|repositor(y|ies)|utils?|helpers?)$/i;

export function mask(path: string): string {
  const parts = path.split("/");
  const file = parts.pop() ?? "";
  const ext = /\.[^.]+$/.exec(file)?.[0] ?? "";
  return [...parts.map((p) => (LABEL_FOLDERS.test(p) ? "dir" : p)), `file${ext}`].join("/");
}
