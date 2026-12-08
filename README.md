# VaultFill Agent

**Fill forms with your private data — without the agent ever seeing it.**

Built for the **Terminal 3 Build+Scale Agent Micro Grant** (DoraHacks, closes 24 Dec 2026).

Every day, freelancers, job seekers, and small sellers paste their most
sensitive data — national ID (KTP) numbers, bank accounts, tax IDs, home
addresses — into job portals, KYC forms, invoices, and chatbots. Once pasted,
that data is gone: stored, copied, leaked. VaultFill removes the paste.

## How it works (the Terminal 3 model, end to end)

VaultFill is built exactly on the T3 Network trust model:

1. **The owner seals a dataset.** Personal fields are encrypted
   (AES-256-GCM) into a vault owned by the owner's DID.
2. **The agent works with placeholders only.** It builds documents from
   templates containing `{{user.ktp_no}}`-style placeholders — it never
   holds, sees, or logs a raw value.
3. **The owner issues a delegation grant.** A scoped permission slip naming
   the agent DID, the exact fields, the allowlisted destinations, an expiry,
   and a credit budget.
4. **The enclave resolves.** A sealed executor (a TEE contract on live T3)
   checks the grant, fills the placeholders inside the boundary, and
   delivers the finished document **only** to the allowlisted destination.
   The agent receives a receipt: fields used + credits spent. Nothing else.
5. **Everything is metered and logged.** Each action consumes credits
   against the acting DID and is written to a tamper-evident, hash-chained
   audit log — what was resolved, for whom, where it went. Never the values.

Denials are first-class: wrong agent DID, expired grant, field outside the
scope, destination not allowlisted, or budget exhausted — all refused, all
logged. The demo runs three abuse cases and all three are denied.

## Product surfaces (real jobs, real data)

- `job-application` — candidate packet for job portals (Glints-style)
- `invoice-header` — seller/payment header for a digital-product store (Lynk.id-style)
- `kyc-prefill` — exchange KYC prefill (Kraken-style)

Each surface is a place a real user hands over private data today. Every
user is a unique DID consuming credits — which is precisely the traction
the grant measures (80%: credits consumed across unique DIDs + analytics
proof; VaultFill exports that proof as JSON/CSV from `src/ledger.ts`).

## Run it

```bash
npm install
npm test        # 7/7 — vault, grants, enclave, denials, audit chain
npm run demo    # full flow incl. abuse cases + traction analytics
```

See [DEMO.md](DEMO.md) for a captured transcript.

## Going live on Terminal 3

Local mode runs the identical semantics offline. To run against the live
T3 Network (sandbox) and start consuming real T3 credits:

1. Claim an API key + test credits (self-serve, instant) at
   <https://www.terminal3.io/claim-page> — sign in with a work email and
   create an organisation (required even solo).
2. Save the key to `.keys/t3n_api_key` (gitignored) or set `T3N_API_KEY`.
3. `npm run demo` — it detects the key and connects via the official
   `@terminal3/t3n-sdk` quickstart flow (handshake → authenticate → DID
   read from the session → TenantClient), implemented in `src/t3.ts`.
   In live mode the dataset moves into a tenant KV map and the fill runs
   as a registered TEE contract; the grant checks map onto T3 delegation
   grants.

## Layout

| File | Role |
| --- | --- |
| `src/did.ts` | Owner/agent DIDs (`did:t3n:...` shape) |
| `src/vault.ts` | AES-256-GCM sealed dataset |
| `src/grants.ts` | Delegation grants: scope, allowlist, expiry, budget |
| `src/enclave.ts` | Sealed placeholder resolver + credit metering |
| `src/agent.ts` | Placeholder-only document templates |
| `src/ledger.ts` | Credit ledger, analytics export, tamper-evident audit log |
| `src/t3.ts` | Live Terminal 3 adapter (official SDK) |
| `src/cli.ts` | End-to-end demo |

## Demo video script (for the submission)

1. (0:00) The problem: a KTP number pasted into a job portal.
2. (0:20) Seal the dataset; show the ciphertext at rest.
3. (0:45) Issue a grant — scope it to one site, one hour, 40 credits.
4. (1:05) Fill the application packet; show the agent's receipt (no values)
   next to what the destination received.
5. (1:35) Abuse reel: three denials, live.
6. (2:00) Traction dashboard: credits per DID, audit chain verified.

---

Solo build by Aldiyawan ([@aldy007x](https://github.com/aldy007x)) —
freelance AI content creator & builder, Cianjur, Indonesia.
Demo data in this repo is fictional.
