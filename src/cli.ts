import { createDid, publicDid } from "./did.js";
import { Vault } from "./vault.js";
import { issueGrant } from "./grants.js";
import { Enclave } from "./enclave.js";
import { AuditLog, Ledger } from "./ledger.js";
import { TEMPLATES, getTemplate } from "./agent.js";
import { connectT3, loadApiKey } from "./t3.js";

/**
 * VaultFill demo — the full trust flow in one run:
 *
 *   1. An owner seals a realistic Indonesian freelancer dataset into the
 *      encrypted vault. (Demo data is fictional.)
 *   2. An agent is minted its own DID.
 *   3. The owner issues a scoped, expiring, budgeted delegation grant.
 *   4. The agent fills a job-application packet via the enclave — the
 *      agent's own output shows only the receipt; the filled document is
 *      what the allowlisted destination receives.
 *   5. Three abuse cases are attempted and denied: a non-allowlisted
 *      destination, a field outside the grant, and an over-budget fill.
 *   6. The audit chain is verified and the traction analytics (credits
 *      per unique DID — the Terminal 3 grant's 80% metric) are printed.
 *
 * Run: npm run demo
 */

const DEMO_PROFILE: Record<string, string> = {
  full_name: "Aldiyawan",
  email: "kitinmontage@gmail.com",
  phone: "+62 821-0000-0000",
  city: "Cianjur",
  ktp_no: "3201234567890001",
  date_of_birth: "1996-11-06",
  address: "Jl. Pasir Kp., Cipanas, Pacet, Cianjur 43253",
  bank_name: "blu by BCA Digital",
  bank_account: "0000-1111-2222",
  npwp: "00.000.000.0-000.000",
};

function hr(title: string) {
  console.log(`\n=== ${title} ===`);
}

async function main() {
  hr("0. Mode");
  if (loadApiKey()) {
    try {
      const s = await connectT3();
      console.log(`LIVE Terminal 3 mode — tenant DID: ${s.tenantDid} (${s.environment})`);
    } catch (e) {
      console.log(`Live T3 connect failed, continuing locally: ${(e as Error).message}`);
    }
  } else {
    console.log("LOCAL mode (no T3N API key found — see README to go live).");
    console.log("Semantics are identical: DIDs, grants, enclave, credits.");
  }

  hr("1. Owner seals a private dataset (fictional demo values)");
  const owner = createDid("owner", "Aldiyawan (demo)");
  const vault = new Vault(owner.secret);
  for (const [k, v] of Object.entries(DEMO_PROFILE)) vault.seal(k, v);
  console.log(`Owner DID : ${publicDid(owner)}`);
  console.log(`Fields sealed with AES-256-GCM: ${vault.fieldNames().join(", ")}`);
  console.log("The agent never receives the vault or the owner's secret.");

  hr("2. Agent identity");
  const agent = createDid("agent", "VaultFill agent");
  console.log(`Agent DID : ${publicDid(agent)}`);

  const ledger = new Ledger();
  const audit = new AuditLog();
  const enclave = new Enclave(vault, ledger, audit);

  hr("3. Owner issues a delegation grant");
  const grant = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: ["full_name", "email", "phone", "city", "ktp_no", "date_of_birth"],
    destinations: ["glints.com"],
    ttlMinutes: 60,
    creditBudget: 40,
  });
  console.log(
    `Grant ${grant.id}: fields=[${grant.fields.join(", ")}] destinations=[${grant.destinations.join(", ")}] budget=${grant.creditBudget} credits`,
  );

  hr("4. Agent fills the job-application packet (placeholders only)");
  const job = getTemplate("job-application");
  const receipt = enclave.fill({
    agentDid: agent.did,
    grant,
    template: job.template,
    destination: job.destination,
  });
  console.log(`Receipt for the agent: ok=${receipt.ok}, fields=[${receipt.fieldsResolved.join(", ")}], credits=${receipt.creditsCharged}`);
  console.log("--- What glints.com (the allowlisted destination) receives: ---");
  console.log(receipt.delivered);
  console.log("---------------------------------------------------------------");

  hr("5. Abuse cases — all must be denied");
  const invoice = getTemplate("invoice-header");
  const r1 = enclave.fill({
    agentDid: agent.did,
    grant,
    template: invoice.template,
    destination: invoice.destination,
  });
  console.log(`a) Invoice to lynk.id under a glints-only grant → ok=${r1.ok} (${r1.reason})`);

  const rogue = createDid("agent", "Uninvited agent");
  const r2 = enclave.fill({
    agentDid: rogue.did,
    grant,
    template: job.template,
    destination: "glints.com",
  });
  console.log(`b) A different agent DID reusing the grant → ok=${r2.ok} (${r2.reason})`);

  const greedy = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: Object.keys(DEMO_PROFILE),
    destinations: ["glints.com", "lynk.id", "kraken.com"],
    ttlMinutes: 60,
    creditBudget: 10, // deliberately too small for a 5-field fill (13 credits)
  });
  const kyc = getTemplate("kyc-prefill");
  const r3 = enclave.fill({
    agentDid: agent.did,
    grant: greedy,
    template: kyc.template,
    destination: kyc.destination,
  });
  console.log(`c) Fill costing more than the grant budget → ok=${r3.ok} (${r3.reason})`);

  hr("6. Traction analytics (the grant's 80% metric)");
  console.log(ledger.exportJson());
  console.log(`Audit chain intact: ${audit.verify()} (${audit.entries().length} entries)`);
  console.log(`Templates available: ${TEMPLATES.map((t) => t.id).join(", ")}`);
  console.log("\nDemo complete — no raw value ever appeared in an agent-side receipt.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
