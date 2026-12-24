# VaultFill — LIVE Terminal 3 run

- Date/time: 2026-12-08T07:34–07:36 UTC (14:34–14:36 WIB)
- Environment: sandbox
- Tenant DID: `did:t3n:44de4308feaeb629ce8cc85f1577dad05cf660c8`
- Authentication: OK — official @terminal3/t3n-sdk flow (handshake → authenticate → session DID read back from the node; key read only from `.keys/t3n_api_key`, never printed/logged/committed)
- me() check: OK — tenant=`did:t3n:44de4308feaeb629ce8cc85f1577dad05cf660c8`, status=active, label=testnet-dev

## What ran live

1. Created the tenant KV map `vaultfill` (`z:<tid>:vaultfill`, private) — it was absent before this run.
2. Sealed the demo dataset locally with AES-256-GCM (project `Vault`, fictional demo values) and wrote all 10 sealed profile fields into the live map via `tenant.maps.entrySet`, plus one `meta/last-live-run` entry — 11 entrySet calls. Only ciphertext ever left this machine.
3. Read `profile/full_name` back via `tenant.maps.entryGet` — sealed round-trip verified (ciphertext only, no plaintext on the wire).
4. A second short session measured the exact per-action metering (balance sampled between actions; balance reads are free).

## Credits consumed (real, from the node's own balance)

The sandbox node's itemised usage feed (`token.get-usage`) returned **0 entries in every session** (`last_settled_seq_no = 0`), so per-action costs below were measured directly against the balance — the node's metering record — rather than taken from the feed.

Main run session (balance 19,939.761131 → 18,958.621453 credits):

| Action | Count | Credits each | Credits |
| --- | ---: | ---: | ---: |
| tenant.me | 1 | 20.079812 | 20.079812 |
| maps.getStatus | 1 | 20.073451 | 20.073451 |
| maps.create | 1 | 140.038143 (derived residual) | 140.038143 |
| maps.entrySet | 11 | 70.079214 | 770.871354 |
| maps.entryGet | 1 | 30.076918 | 30.076918 |
| t3n.getUsage | 7 | 0 | 0 |
| **Total** | | | **981.139678** |

Metering-measurement session (balance 18,958.621453 → 18,748.224455 credits): me 20.079812 + getStatus 20.073451 + entrySet 70.079214 + entryGet 30.076918 + entrySet (~1.4 KB value) 70.087603 = **210.396998 credits**.

**Grand total live credits consumed under this DID today: 1,191.536676 credits** (final balance 18,748.224455 credits).

## Proof files

- `live-analytics.json` / `live-analytics.csv` — Ledger export (src/ledger.ts): 1,191.536676 credits under 1 unique DID, 20 metered actions.
- `live-usage-raw.json` — balance snapshots, per-action unit costs, and the usage-feed caveat above.
- Scripts: `src/live-run.ts` (the run), `src/diag-meter.ts` (per-action metering), `src/finalize-live.ts` (this proof).

## Honest scope note

This run proves live authentication, the tenant, the sealed dataset stored in the tenant's live KV map, and real metered credit consumption under the tenant DID. It does **not** yet include the TEE-contract path: registering the Rust `agent-vault-starter` WASM contract, creating an organisation + funded agent, granting the agent one function, and invoking it (the agent's calls would then meter under the agent's own DID, adding unique DIDs). That is the documented next step (docs.terminal3.io walkthrough steps 1–4 + Create Organisation).

**Update — the TEE-contract path has now been executed; see the next section. The tenant figures above and in the analytics export stand unchanged.**

---

# Agent (TEE-contract) run — second unique DID

- Date/time: 2026-12-08T07:43–07:52 UTC (14:43–14:52 WIB)
- Environment: sandbox
- Organisation: `did:t3n:be6c225649017b8d5233c21349646359d16f12a1` ("VaultFill") — `myOrgs()` returned none under this account, so it was created in this run (the org is a wrapper; the tenant, contract and maps stay in the tenant namespace)
- Agent DID: `did:t3n:9dfedecb1d8ebb0f734728f46cf4164769a81b0c` ("VaultFill Checker", keyId `3adc07806254c2b7`) — created through the organisation; its one-time API key was written straight to `.keys/agent_api_key` (mode 600, gitignored) and never printed, logged, or committed
- Contract: `z:44de4308feaeb629ce8cc85f1577dad05cf660c8:vault`, numeric contract id **1259**, version 0.1.0

## What ran live

1. **Built** the reference contract from `Terminal-3/agent-vault-starter` (cloned as a sibling folder, per the walkthrough): `cargo build --target wasm32-wasip2 --release` → `agent_vault_starter.wasm` (224 KB).
2. **Registered** it under the tenant as tail `vault` (`tenant.contracts.register`) → contract id 1259, and created the private map `z:<tid>:vault` with readers/writers `{ only: [1259] }` — only the contract can touch it.
3. **Stored** the starter's fictional customer record (`examples/customer.json`) as the customer via a session self call (`store` → `{"stored":true}`; no grant needed, `is_delegated` false).
4. **Created + funded the agent**: `createAgent` through the organisation, then `fundAgent` moved **25 credits** from Aldiyawan's own balance to the agent (token ledger seq 28844). Roster read-back via `listAgents` confirms the agent.
5. **Granted exactly one function**: member delegation `updateMemberDelegation(fanOutGrant({ grantee: agent, contract_id: z:<tid>:vault, scopes: [], allowed_hosts: [] }, ["check"]))`. Read-back shows exactly one row — `check` only, 90-day window (valid 1796715864 → 1804491864). `store` and `forget` were NOT granted.
6. **Agent invoked `check`** (stateless `invoke` with the agent's API key, `pii_did` = the tenant/customer DID) with the demo rules packet (`examples/rules.json`: min_age 18, residency_in [GB, IE], kyc_verified, id_not_expired, min_monthly_income_cents 300000, account_open_min_months 12). `discoverWhoami` first resolved the key to the agent DID, and `discoverCheckDelegation` returned `authorised: true` (satisfied: member_delegation `check`; missing: []). Result: **all six answers `true`** — booleans only, no values.
7. **Ungranted call denied**: the agent then attempted `store` on the same contract. The node refused it before the contract ran — `invoke` threw `InvokeError` with HTTP status **403** (the SDK drops the response body by design; the node's reason for this refusal class is `function_not_delegated`). The boundary held a second way too: even a granted `store` would be refused by the contract itself, which rejects every delegated call.
8. **Execution proof** (org activity log, `getActivityLog` filtered by the agent DID):
   - seq 432448 — `check` → **success**, actor = agent DID, on_behalf_of = tenant DID, custom `{all_passed: "true", rules_asked: "6", vault_op: "check"}`
   - seq 432449 — `store` → **denied**, actor = agent DID

## Agent-DID credits — measured honestly

The node charges the authenticated caller, so both calls were billed to the **agent's** balance, not the tenant's (docs, walkthrough step 4). The exact amount, however, is **not yet measurable** on this sandbox, and no figure is invented here:

- The signed org usage report (`t3n-usage-report/v1`, `getOrgUsageReport` for the 2026-12-08 UTC window, report `sha256:b62f88…`, status completed, not truncated) was fetched **twice**, ~15 minutes apart: `totals` all zero and `usage` empty both times — no settled metering rows for the agent's calls.
- This matches the first run's behaviour (the token usage feed returned 0 entries for the tenant's own metered actions) and the docs' explicit limitation: *"There is currently no call that shows you an agent's balance, and `getUsage()` doesn't list funding transfers."*
- So the agent's consumption is reported as: **> 0 and <= 25 credits** (its total funding), exact figure pending settlement in the node's metering report. The analytics export records the agent DID with **0 settled credits** and detail rows explaining exactly this, rather than claiming a number nobody measured.

## Updated traction totals

- Unique DIDs: **2** (tenant + agent)
- Measured credits: tenant **1,191.536676** (unchanged) + agent **0 settled** (unmeasured, bounded above) = **grand total 1,191.536676 measured credits**, with a second DID now demonstrably executing granted work live.
- `live-analytics.json` / `live-analytics.csv`: 22 entries (20 tenant + 2 agent executions). `live-usage-raw.json` gained an `agentRun` block with the full record (funding seq, grant, activity entries, usage-report meta, and this metering note).
- Memo (not added to the totals above): this run's tenant-side session costs — contract register, map create, `store`, org/agent creation and the 25-credit transfer out — were billed to the tenant balance as usual (sampled: 18,728.144465 → 17,067.725045 across setup; → 16,862.544236 after the agent phase, which includes the 25-credit transfer). They are deliberately NOT merged into the first run's recorded tenant total.
- Scripts: `src/agent-run.ts` (the five phases, checkpointed in `.keys/agent-state.json`), `src/finalize-agent.ts` (this proof).
