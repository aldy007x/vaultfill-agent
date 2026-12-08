import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";

/**
 * The owner's encrypted dataset — the "vault".
 *
 * Every field (KTP number, bank account, address, ...) is stored as an
 * individual AES-256-GCM sealed record. The vault key is derived from the
 * owner's DID secret with scrypt and is held ONLY by the enclave side of the
 * process (see enclave.ts). The agent side never imports this module's
 * decryption path with real values — it works with placeholders.
 *
 * On the live Terminal 3 Network this same dataset lives in a tenant KV map
 * and is read inside a TEE; the interface here (`seal` / `open` /
 * `fieldNames`) is deliberately identical so the swap is mechanical.
 */
export interface SealedField {
  field: string;
  iv: string;
  tag: string;
  ciphertext: string;
}

export class Vault {
  private key: Buffer;
  private records = new Map<string, SealedField>();

  constructor(ownerSecret: string) {
    const salt = Buffer.from("vaultfill-vault-v1", "utf8");
    this.key = scryptSync(Buffer.from(ownerSecret, "hex"), salt, 32);
  }

  /** Encrypt and store one field. Returns the sealed record (no plaintext). */
  seal(field: string, plaintext: string): SealedField {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, "utf8"),
      cipher.final(),
    ]);
    const record: SealedField = {
      field,
      iv: iv.toString("hex"),
      tag: cipher.getAuthTag().toString("hex"),
      ciphertext: ciphertext.toString("hex"),
    };
    this.records.set(field, record);
    return record;
  }

  /** Decrypt one field. Enclave-only: callers must hold a valid grant. */
  open(field: string): string {
    const record = this.records.get(field);
    if (!record) throw new Error(`vault: unknown field "${field}"`);
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.key,
      Buffer.from(record.iv, "hex"),
    );
    decipher.setAuthTag(Buffer.from(record.tag, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(record.ciphertext, "hex")),
      decipher.final(),
    ]).toString("utf8");
  }

  has(field: string): boolean {
    return this.records.has(field);
  }

  /** Field names are metadata, safe to expose; values are not. */
  fieldNames(): string[] {
    return [...this.records.keys()];
  }

  /** Serialise the sealed vault (ciphertext only — safe to persist/share). */
  exportSealed(): SealedField[] {
    return [...this.records.values()];
  }
}
