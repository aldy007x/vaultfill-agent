import type { Vault } from "./vault.js";
import { checkGrant, type Grant } from "./grants.js";
import { AuditLog, Ledger } from "./ledger.js";

/**
 * The enclave — VaultFill's sealed execution boundary.
 *
 * This is the piece that mirrors a Terminal 3 TEE contract:
 *   1. The agent submits a template containing placeholders like
 *      `{{user.ktp_no}}` — never a raw value.
 *   2. The enclave checks the owner's delegation grant (agent DID, field
 *      scope, destination allowlist, expiry, credit budget).
 *   3. Only inside the enclave are placeholders resolved from the owner's
 *      encrypted vault.
 *   4. The filled result goes ONLY to the allowlisted destination; the
 *      agent receives a receipt (fields used, credits spent) — not values.
 *   5. Every attempt, filled or denied, lands in the tamper-evident log
 *      and consumes metering credits on success.
 *
 * Credit costs (sandbox metering, same shape as T3 credits):
 *   - resolve one field: 2 credits
 *   - deliver one filled document: 3 credits
 */
export const CREDIT_PER_FIELD = 2;
export const CREDIT_PER_DELIVERY = 3;

const PLACEHOLDER = /\{\{user\.([a-z0-9_]+)\}\}/g;

export interface FillRequest {
  agentDid: string;
  grant: Grant;
  template: string;
  destination: string;
}

export interface FillReceipt {
  ok: boolean;
  reason?: string;
  fieldsResolved: string[];
  creditsCharged: number;
  /** Present only on success — this is what the destination receives. */
  delivered?: string;
}

export class Enclave {
  constructor(
    private vault: Vault,
    private ledger: Ledger,
    private audit: AuditLog,
  ) {}

  /** Extract the field names a template asks for, without resolving them. */
  static fieldsIn(template: string): string[] {
    return [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1]))];
  }

  fill(req: FillRequest): FillReceipt {
    const fields = Enclave.fieldsIn(req.template);
    const creditsNeeded =
      fields.length * CREDIT_PER_FIELD + CREDIT_PER_DELIVERY;

    const check = checkGrant(
      req.grant,
      req.agentDid,
      fields,
      req.destination,
      creditsNeeded,
    );
    if (!check.ok) {
      this.audit.append({
        ts: Date.now(),
        agentDid: req.agentDid,
        fields,
        destination: req.destination,
        outcome: "denied",
        reason: check.reason,
      });
      return {
        ok: false,
        reason: check.reason,
        fieldsResolved: [],
        creditsCharged: 0,
      };
    }

    for (const f of fields) {
      if (!this.vault.has(f)) {
        this.audit.append({
          ts: Date.now(),
          agentDid: req.agentDid,
          fields,
          destination: req.destination,
          outcome: "denied",
          reason: `vault has no field "${f}"`,
        });
        return {
          ok: false,
          reason: `vault has no field "${f}"`,
          fieldsResolved: [],
          creditsCharged: 0,
        };
      }
    }

    // --- sealed section: plaintext exists only inside this block ---
    const delivered = req.template.replace(PLACEHOLDER, (_m, field: string) =>
      this.vault.open(field),
    );
    // ---------------------------------------------------------------

    req.grant.creditsUsed += creditsNeeded;
    this.ledger.record(
      req.agentDid,
      "fill",
      creditsNeeded,
      `fields=${fields.join("+")} dest=${req.destination}`,
    );
    this.audit.append({
      ts: Date.now(),
      agentDid: req.agentDid,
      fields,
      destination: req.destination,
      outcome: "filled",
    });

    return {
      ok: true,
      fieldsResolved: fields,
      creditsCharged: creditsNeeded,
      delivered,
    };
  }
}
