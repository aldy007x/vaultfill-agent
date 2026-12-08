import { test } from "node:test";
import assert from "node:assert/strict";
import { createDid } from "../src/did.js";
import { Vault } from "../src/vault.js";
import { issueGrant } from "../src/grants.js";
import { Enclave } from "../src/enclave.js";
import { AuditLog, Ledger } from "../src/ledger.js";
import { getTemplate } from "../src/agent.js";

function setup() {
  const owner = createDid("owner", "test owner");
  const agent = createDid("agent", "test agent");
  const vault = new Vault(owner.secret);
  vault.seal("full_name", "Test Person");
  vault.seal("ktp_no", "1234567890123456");
  vault.seal("email", "test@example.com");
  const ledger = new Ledger();
  const audit = new AuditLog();
  const enclave = new Enclave(vault, ledger, audit);
  return { owner, agent, vault, ledger, audit, enclave };
}

test("vault round-trips a sealed field and hides it at rest", () => {
  const { vault } = setup();
  assert.equal(vault.open("ktp_no"), "1234567890123456");
  const sealed = JSON.stringify(vault.exportSealed());
  assert.ok(!sealed.includes("1234567890123456"), "ciphertext must not contain the plaintext");
});

test("happy path: allowlisted fill resolves placeholders and meters credits", () => {
  const { owner, agent, enclave, ledger } = setup();
  const grant = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: ["full_name", "email"],
    destinations: ["glints.com"],
    ttlMinutes: 60,
    creditBudget: 50,
  });
  const r = enclave.fill({
    agentDid: agent.did,
    grant,
    template: "Name: {{user.full_name}}\nEmail: {{user.email}}",
    destination: "glints.com",
  });
  assert.equal(r.ok, true);
  assert.equal(r.delivered, "Name: Test Person\nEmail: test@example.com");
  assert.equal(r.creditsCharged, 2 * 2 + 3); // 2 fields + delivery
  assert.equal(ledger.totalCredits(), 7);
  assert.deepEqual(ledger.uniqueDids(), [agent.did]);
});

test("agent receipt never contains a raw value", () => {
  const { owner, agent, enclave } = setup();
  const grant = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: ["ktp_no"],
    destinations: ["glints.com"],
    ttlMinutes: 60,
    creditBudget: 50,
  });
  const r = enclave.fill({
    agentDid: agent.did,
    grant,
    template: "KTP: {{user.ktp_no}}",
    destination: "glints.com",
  });
  const { delivered, ...receiptOnly } = r;
  assert.ok(!JSON.stringify(receiptOnly).includes("1234567890123456"));
  assert.ok(delivered?.includes("1234567890123456"));
});

test("denies a destination outside the grant allowlist", () => {
  const { owner, agent, enclave } = setup();
  const grant = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: ["full_name"],
    destinations: ["glints.com"],
    ttlMinutes: 60,
    creditBudget: 50,
  });
  const r = enclave.fill({
    agentDid: agent.did,
    grant,
    template: getTemplate("invoice-header").template,
    destination: "lynk.id",
  });
  assert.equal(r.ok, false);
  assert.match(r.reason ?? "", /not allowlisted|outside the grant scope/);
});

test("denies a different agent DID reusing someone else's grant", () => {
  const { owner, agent, enclave } = setup();
  const rogue = createDid("agent", "rogue");
  const grant = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: ["full_name"],
    destinations: ["glints.com"],
    ttlMinutes: 60,
    creditBudget: 50,
  });
  const r = enclave.fill({
    agentDid: rogue.did,
    grant,
    template: "Name: {{user.full_name}}",
    destination: "glints.com",
  });
  assert.equal(r.ok, false);
  assert.match(r.reason ?? "", /does not match/);
});

test("denies an expired grant and an over-budget fill", () => {
  const { owner, agent, enclave } = setup();
  const expired = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: ["full_name"],
    destinations: ["glints.com"],
    ttlMinutes: -1,
    creditBudget: 50,
  });
  const r1 = enclave.fill({
    agentDid: agent.did,
    grant: expired,
    template: "Name: {{user.full_name}}",
    destination: "glints.com",
  });
  assert.equal(r1.ok, false);
  assert.match(r1.reason ?? "", /expired/);

  const tiny = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: ["full_name", "email", "ktp_no"],
    destinations: ["glints.com"],
    ttlMinutes: 60,
    creditBudget: 5,
  });
  const r2 = enclave.fill({
    agentDid: agent.did,
    grant: tiny,
    template: "{{user.full_name}} {{user.email}} {{user.ktp_no}}",
    destination: "glints.com",
  });
  assert.equal(r2.ok, false);
  assert.match(r2.reason ?? "", /budget exhausted/);
});

test("audit log is tamper-evident and records denials too", () => {
  const { owner, agent, enclave, audit } = setup();
  const grant = issueGrant({
    ownerDid: owner.did,
    agentDid: agent.did,
    fields: ["full_name"],
    destinations: ["glints.com"],
    ttlMinutes: 60,
    creditBudget: 50,
  });
  enclave.fill({
    agentDid: agent.did,
    grant,
    template: "Name: {{user.full_name}}",
    destination: "glints.com",
  });
  enclave.fill({
    agentDid: agent.did,
    grant,
    template: "Name: {{user.full_name}}",
    destination: "evil.example",
  });
  assert.equal(audit.entries().length, 2);
  assert.equal(audit.entries()[1].outcome, "denied");
  assert.equal(audit.verify(), true);
  // Forging an entry must break verification.
  (audit.entries() as unknown as { outcome: string }[])[0].outcome = "denied";
  assert.equal(audit.verify(), false);
});
