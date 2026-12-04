import { createHash } from "node:crypto";
import { currentHead, rawFile } from "./github";
import type { RepoRef } from "./repo-url";

export type Staleness =
  | { state: "current" }
  // The repository has new commits, but this file is byte-for-byte the same.
  | { state: "moved"; head: string }
  | { state: "changed"; head: string }
  | { state: "gone"; head: string }
  | { state: "unknown"; reason: string };

export function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

// Compares what was analysed with the head of the branch today: whether the
// repository moved past the analysed commit, and whether this file changed.
export async function staleness(ref: RepoRef, analysedCommit: string, file: { path: string; sha256: string } | null): Promise<Staleness> {
  try {
    const head = await currentHead(ref);
    if (head.sha === analysedCommit) return { state: "current" };
    if (!file) return { state: "moved", head: head.sha };
    const now = await rawFile(ref, head.sha, file.path);
    if (now === null) return { state: "gone", head: head.sha };
    return sha256(now) === file.sha256 ? { state: "moved", head: head.sha } : { state: "changed", head: head.sha };
  } catch (e) {
    return { state: "unknown", reason: e instanceof Error ? e.message : String(e) };
  }
}
