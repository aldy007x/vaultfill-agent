import { createHash } from "node:crypto";

/**
 * Credit ledger — VaultFill's traction meter.
 *
 * The Terminal 3 grant is judged 80% on traction, gauged by "credits
 * consumed across your set of unique DIDs" plus a submitted analytics proof.
 * Every enclave action therefore meters credits against the acting DID and
 * appends to this ledger, which exports exactly that proof: per-DID credit
 * totals, unique DID count, and an action histogram, as JSON or CSV.
 */
export interface LedgerEntry {
  ts: number;
  did: string;
  action: string;
  credits: number;
  detail: string;
}

export class Ledger {
  private entries: LedgerEntry[] = [];

  record(did: string, action: string, credits: number, detail: string): void {
    this.entries.push({ ts: Date.now(), did, action, credits, detail });
  }

  totalCredits(): number {
    return this.entries.reduce((s, e) => s + e.credits, 0);
  }

  uniqueDids(): string[] {
    return [...new Set(this.entries.map((e) => e.did))];
  }

  creditsByDid(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const e of this.entries) out[e.did] = (out[e.did] ?? 0) + e.credits;
    return out;
  }

  analytics() {
    const byAction: Record<string, number> = {};
    for (const e of this.entries)
      byAction[e.action] = (byAction[e.action] ?? 0) + 1;
    return {
      generatedAt: new Date().toISOString(),
      totalCredits: this.totalCredits(),
      uniqueDids: this.uniqueDids().length,
      creditsByDid: this.creditsByDid(),
      actionsByType: byAction,
      entries: this.entries.length,
    };
  }

  exportJson(): string {
    return JSON.stringify(this.analytics(), null, 2);
  }

  exportCsv(): string {
    const rows = ["ts,did,action,credits,detail"];
    for (const e of this.entries)
      rows.push(
        [
          new Date(e.ts).toISOString(),
          e.did,
          e.action,
          String(e.credits),
          `"${e.detail.replaceAll('"', '""')}"`,
        ].join(","),
      );
    return rows.join("\n");
  }
}

/**
 * Tamper-evident audit log: each entry chains to the previous entry's hash,
 * so any later edit breaks the chain — the same property T3's action log
 * advertises. Entries record WHAT was resolved for WHOM and WHERE it went,
 * never the resolved values themselves.
 */
export interface AuditEntry {
  seq: number;
  ts: number;
  agentDid: string;
  fields: string[];
  destination: string;
  outcome: "filled" | "denied";
  reason?: string;
  prevHash: string;
  hash: string;
}

export class AuditLog {
  private chain: AuditEntry[] = [];

  append(e: Omit<AuditEntry, "seq" | "prevHash" | "hash">): AuditEntry {
    const prevHash =
      this.chain.length === 0
        ? "GENESIS"
        : this.chain[this.chain.length - 1].hash;
    const body = { ...e, seq: this.chain.length, prevHash };
    const hash = createHash("sha256")
      .update(JSON.stringify(body))
      .digest("hex");
    const entry: AuditEntry = { ...body, hash };
    this.chain.push(entry);
    return entry;
  }

  verify(): boolean {
    for (let i = 0; i < this.chain.length; i++) {
      const { hash, ...rest } = this.chain[i];
      const expected = createHash("sha256")
        .update(JSON.stringify(rest))
        .digest("hex");
      if (expected !== hash) return false;
      if (i > 0 && this.chain[i].prevHash !== this.chain[i - 1].hash)
        return false;
    }
    return true;
  }

  entries(): readonly AuditEntry[] {
    return this.chain;
  }
}
