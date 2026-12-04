import { spawn } from "node:child_process";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import type { RepoRef } from "./repo-url";

// Public repositories only, fetched anonymously: no token is requested,
// sent or stored. The anonymous API allows 60 requests an hour per IP, and a
// run spends two.
const API = "https://api.github.com";
const HEADERS = { Accept: "application/vnd.github+json", "User-Agent": "code-meridian" };

// Stated limit rather than an architecture: there is no queue or worker.
export const MAX_ARCHIVE_BYTES = 150 * 1024 * 1024;

export class FetchError extends Error {}

async function api(path: string, ref: RepoRef, accept?: string): Promise<Response> {
  const res = await fetch(`${API}${path}`, { headers: accept ? { ...HEADERS, Accept: accept } : HEADERS });
  if (res.ok) return res;
  if (res.status === 404)
    throw new FetchError(`GitHub has no public repository ${ref.owner}/${ref.name}. It doesn't exist, or it's private.`);
  if ((res.status === 403 || res.status === 429) && res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    const at = Number.isFinite(reset) ? ` It resets at ${new Date(reset * 1000).toISOString().slice(11, 16)} UTC.` : "";
    throw new FetchError(`GitHub's anonymous rate limit (60 requests an hour) is used up.${at}`);
  }
  throw new FetchError(`GitHub answered ${res.status} ${res.statusText} for ${path}.`);
}

export interface Located {
  sha: string;
  branch: string;
}

// The commit is pinned before the download, so the archive and the recorded
// sha are the same tree even if someone pushes in between.
export async function locate(ref: RepoRef): Promise<Located> {
  const repo = (await (await api(`/repos/${ref.owner}/${ref.name}`, ref)).json()) as {
    default_branch?: unknown;
    private?: unknown;
    size?: unknown;
  };
  if (repo.private === true) throw new FetchError(`${ref.owner}/${ref.name} is private. Only public repositories can be analysed.`);
  if (typeof repo.default_branch !== "string") throw new FetchError("GitHub's answer had no default branch.");
  const branch = repo.default_branch;
  const sha = (await (await api(`/repos/${ref.owner}/${ref.name}/commits/${encodeURIComponent(branch)}`, ref, "application/vnd.github.sha")).text()).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new FetchError(`GitHub returned "${sha.slice(0, 50)}" as the head of ${branch}, not a commit sha.`);
  return { sha, branch };
}

// Extraction uses the system tar (bsdtar on macOS and Windows 10+), which
// refuses absolute paths and ".." entries by default. The top folder GitHub
// wraps the archive in is stripped.
export async function downloadArchive(ref: RepoRef, sha: string, dest: string): Promise<number> {
  const res = await fetch(`https://codeload.github.com/${ref.owner}/${ref.name}/tar.gz/${sha}`, { headers: HEADERS });
  if (!res.ok || !res.body) throw new FetchError(`Downloading the archive failed: ${res.status} ${res.statusText}.`);

  let bytes = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _enc, done) {
      bytes += chunk.length;
      if (bytes > MAX_ARCHIVE_BYTES)
        done(new FetchError(`The archive is over ${MAX_ARCHIVE_BYTES / 1024 / 1024} MB, the limit for one run.`));
      else done(null, chunk);
    },
  });
  const tar = spawn("tar", ["-xzf", "-", "-C", dest, "--strip-components=1"], { stdio: ["pipe", "ignore", "pipe"] });
  let stderr = "";
  tar.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
  const exited = new Promise<number | null>((resolve, reject) => {
    tar.on("error", (e) => reject(new FetchError(`Couldn't run tar to unpack the archive: ${e.message}`)));
    tar.on("close", resolve);
  });

  try {
    await pipeline(Readable.fromWeb(res.body as WebReadableStream<Uint8Array>), limit, tar.stdin);
  } catch (e) {
    tar.kill();
    await exited.catch(() => null);
    throw e;
  }
  const code = await exited;
  if (code !== 0) throw new FetchError(`Unpacking the archive failed (tar exit ${code}): ${stderr.trim().slice(0, 300)}`);
  return bytes;
}

// A file's raw bytes at a commit or branch, from GitHub's raw host (not the
// rate-limited API). Null when it isn't there.
export async function rawFile(ref: RepoRef, at: string, file: string): Promise<Buffer | null> {
  const path = file.split("/").map(encodeURIComponent).join("/");
  const res = await fetch(`https://raw.githubusercontent.com/${ref.owner}/${ref.name}/${encodeURIComponent(at)}/${path}`, { headers: { "User-Agent": HEADERS["User-Agent"] } });
  if (res.status === 404) return null;
  if (!res.ok) throw new FetchError(`Fetching ${file} from GitHub failed: ${res.status} ${res.statusText}.`);
  return Buffer.from(await res.arrayBuffer());
}

// The head of a branch, asked of the API at most once a minute per
// repository, since anonymous calls are 60 an hour.
const heads = new Map<string, { at: number; head: Located }>();
export async function currentHead(ref: RepoRef): Promise<Located> {
  const key = `${ref.owner}/${ref.name}`;
  const hit = heads.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.head;
  const head = await locate(ref);
  heads.set(key, { at: Date.now(), head });
  return head;
}
