export interface RepoRef {
  owner: string;
  name: string;
}

const OWNER = /^[a-z0-9](?:[a-z0-9-]{0,38})$/;
const NAME = /^[a-z0-9._-]{1,100}$/;

// GitHub names are case-insensitive, so the stored form is lower case: the
// same repository typed two ways is still one project.
export function parseRepoUrl(input: string): RepoRef | { error: string } {
  let s = input.trim();
  if (s === "") return { error: "Paste a GitHub repository URL." };
  s = s.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  if (/^github\.com\//i.test(s)) s = s.slice("github.com/".length);
  else if (s.includes(".") && s.split("/")[0].includes(".")) return { error: "Only github.com repositories are supported." };
  const [owner = "", rawName = ""] = s.split(/[/?#]/);
  const name = rawName.replace(/\.git$/i, "");
  const ref = { owner: owner.toLowerCase(), name: name.toLowerCase() };
  if (!OWNER.test(ref.owner) || !NAME.test(ref.name) || ref.name === "." || ref.name === "..")
    return { error: `"${input.trim()}" isn't a GitHub repository URL. Expected github.com/owner/name.` };
  return ref;
}
