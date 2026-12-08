import { createHash } from "node:crypto";

/**
 * Delegation grants — the owner's permission slip for an agent.
 *
 * Mirrors Terminal 3's delegation model: before an agent may touch a field,
 * the owner issues a grant that names the agent DID, the exact fields in
 * scope, the allowlisted destinations the filled output may go to, an expiry,
 * and a credit budget. The enclave refuses anything outside the grant.
 */
export interface Grant {
  id: string;
  ownerDid: string;
  agentDid: string;
  /** Field names the agent may resolve, e.g. ["full_name", "ktp_no"]. */
  fields: string[];
  /** Destinations the filled result may be sent to, e.g. ["glints.com"]. */
  destinations: string[];
  /** Unix ms after which the grant is void. */
  expiresAt: number;
  /** Maximum credits this grant may consume. */
  creditBudget: number;
  creditsUsed: number;
}

export function issueGrant(params: {
  ownerDid: string;
  agentDid: string;
  fields: string[];
  destinations: string[];
  ttlMinutes: number;
  creditBudget: number;
}): Grant {
  const id = createHash("sha256")
    .update(
      JSON.stringify({
        ...params,
        nonce: Date.now(),
        rand: Math.random(),
      }),
    )
    .digest("hex")
    .slice(0, 16);
  return {
    id: `grant-${id}`,
    ownerDid: params.ownerDid,
    agentDid: params.agentDid,
    fields: [...params.fields],
    destinations: [...params.destinations],
    expiresAt: Date.now() + params.ttlMinutes * 60_000,
    creditBudget: params.creditBudget,
    creditsUsed: 0,
  };
}

export type GrantCheck =
  | { ok: true }
  | { ok: false; reason: string };

export function checkGrant(
  grant: Grant,
  agentDid: string,
  fields: string[],
  destination: string,
  creditsNeeded: number,
  now: number = Date.now(),
): GrantCheck {
  if (grant.agentDid !== agentDid)
    return { ok: false, reason: "agent DID does not match the grant" };
  if (now > grant.expiresAt) return { ok: false, reason: "grant expired" };
  for (const f of fields)
    if (!grant.fields.includes(f))
      return { ok: false, reason: `field "${f}" is outside the grant scope` };
  if (!grant.destinations.includes(destination))
    return {
      ok: false,
      reason: `destination "${destination}" is not allowlisted in the grant`,
    };
  if (grant.creditsUsed + creditsNeeded > grant.creditBudget)
    return { ok: false, reason: "grant credit budget exhausted" };
  return { ok: true };
}
