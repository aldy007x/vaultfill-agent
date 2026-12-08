# VaultFill — demo transcript

Captured from a real run: `npm run demo` (local mode, fictional demo values).
Tests: `npm test` — 7/7 pass.

```text
=== 0. Mode ===
LOCAL mode (no T3N API key found — see README to go live).
Semantics are identical: DIDs, grants, enclave, credits.

=== 1. Owner seals a private dataset (fictional demo values) ===
Owner DID : did:t3n:local-owner-2a71a4c0186b791bba91a093e273c9d0
Fields sealed with AES-256-GCM: full_name, email, phone, city, ktp_no, date_of_birth, address, bank_name, bank_account, npwp
The agent never receives the vault or the owner's secret.

=== 2. Agent identity ===
Agent DID : did:t3n:local-agent-019deaf64574c429c84e5983377eceb3

=== 3. Owner issues a delegation grant ===
Grant grant-951d966da6b580e8: fields=[full_name, email, phone, city, ktp_no, date_of_birth] destinations=[glints.com] budget=40 credits

=== 4. Agent fills the job-application packet (placeholders only) ===
Receipt for the agent: ok=true, fields=[full_name, email, phone, city, ktp_no, date_of_birth], credits=15
--- What glints.com (the allowlisted destination) receives: ---
CANDIDATE PACKET
Name: Aldiyawan
Email: kitinmontage@gmail.com
Phone: +62 821-0000-0000
City: Cianjur
KTP No: 3201234567890001
Date of birth: 1996-11-06
---------------------------------------------------------------

=== 5. Abuse cases — all must be denied ===
a) Invoice to lynk.id under a glints-only grant → ok=false (field "address" is outside the grant scope)
b) A different agent DID reusing the grant → ok=false (agent DID does not match the grant)
c) Fill costing more than the grant budget → ok=false (grant credit budget exhausted)

=== 6. Traction analytics (the grant's 80% metric) ===
{
  "generatedAt": "2026-12-08T07:21:33.841Z",
  "totalCredits": 15,
  "uniqueDids": 1,
  "creditsByDid": {
    "did:t3n:local-agent-019deaf64574c429c84e5983377eceb3": 15
  },
  "actionsByType": {
    "fill": 1
  },
  "entries": 1
}
Audit chain intact: true (4 entries)
Templates available: job-application, invoice-header, kyc-prefill

Demo complete — no raw value ever appeared in an agent-side receipt.
```
