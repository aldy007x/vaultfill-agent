import { createHash, randomBytes } from "node:crypto";

/**
 * Decentralised identifiers for VaultFill participants.
 *
 * Owners and agents each get their own DID, mirroring the Terminal 3 model
 * where every agent signs with its own `did:t3n:...` and every dataset is
 * owned by a user DID. Locally we mint `did:t3n:local-...` identifiers with
 * the same shape; when the agent runs against the live T3 Network the DID is
 * read back from `client.authenticate()` instead (see t3.ts) — it is never
 * derived or hardcoded, exactly as the T3 docs require.
 */
export interface DidIdentity {
  did: string;
  /** Local signing secret (hex). Never leaves the owner's machine in live mode. */
  secret: string;
  kind: "owner" | "agent";
  label: string;
}

function base32hex(buf: Buffer): string {
  // Compact, URL-safe fingerprint used as the DID's unique segment.
  return createHash("sha256").update(buf).digest("hex").slice(0, 32);
}

export function createDid(kind: "owner" | "agent", label: string): DidIdentity {
  const secret = randomBytes(32).toString("hex");
  const fingerprint = base32hex(Buffer.from(secret, "hex"));
  return {
    did: `did:t3n:local-${kind}-${fingerprint}`,
    secret,
    kind,
    label,
  };
}

/** Public view of an identity — safe to show the agent and to log. */
export function publicDid(id: DidIdentity): string {
  return id.did;
}
