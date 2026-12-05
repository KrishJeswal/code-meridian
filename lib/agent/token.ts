import { createPrivateKey, sign, type JsonWebKey } from "node:crypto";

// The agent's credential: a short-lived ES256 JWT signed with a key imported
// into the project's Supabase JWT signing keys, so the database itself
// verifies it. It names exactly one analysis and its organization; the
// policies give a token with `analysis_id` that analysis's rows and nothing
// else, read-only. The agent is never told which analysis it reads: the
// analysis lives only in here.
const LIFETIME_S = 600;

function signingKey(): { kid: string; key: ReturnType<typeof createPrivateKey> } {
  const raw = process.env.AGENT_JWT_PRIVATE_JWK;
  if (!raw?.trim()) throw new Error("AGENT_JWT_PRIVATE_JWK is missing");
  const jwk = JSON.parse(raw) as JsonWebKey & { kid?: string };
  if (!jwk.kid) throw new Error("AGENT_JWT_PRIVATE_JWK has no kid");
  return { kid: jwk.kid, key: createPrivateKey({ key: jwk, format: "jwk" }) };
}

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");

export function mintAnalysisToken(input: { orgId: string; analysisId: string; userId: string }): string {
  const { kid, key } = signingKey();
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: "ES256", typ: "JWT", kid });
  const body = b64({
    sub: `agent:${input.userId}`,
    role: "authenticated",
    aud: "authenticated",
    iat: now,
    exp: now + LIFETIME_S,
    o: { id: input.orgId },
    analysis_id: input.analysisId,
  });
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  return `${head}.${body}.${sig}`;
}
