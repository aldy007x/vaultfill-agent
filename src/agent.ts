/**
 * The agent side of VaultFill.
 *
 * The agent builds document templates for real jobs people actually hand
 * their private data to — job applications, invoice headers, KYC prefill —
 * using ONLY placeholders. It never imports the vault and never sees a raw
 * value; it hands templates to the enclave and receives receipts.
 *
 * Each template is a "product surface": every real user who runs one is a
 * unique DID consuming credits, which is precisely the adoption the
 * Terminal 3 grant measures.
 */
export interface JobTemplate {
  id: string;
  title: string;
  destination: string;
  template: string;
}

export const TEMPLATES: JobTemplate[] = [
  {
    id: "job-application",
    title: "Job application packet (Glints-style)",
    destination: "glints.com",
    template: [
      "CANDIDATE PACKET",
      "Name: {{user.full_name}}",
      "Email: {{user.email}}",
      "Phone: {{user.phone}}",
      "City: {{user.city}}",
      "KTP No: {{user.ktp_no}}",
      "Date of birth: {{user.date_of_birth}}",
    ].join("\n"),
  },
  {
    id: "invoice-header",
    title: "Invoice / payment header for a digital-product store",
    destination: "lynk.id",
    template: [
      "SELLER INVOICE HEADER",
      "Seller: {{user.full_name}}",
      "Business address: {{user.address}}",
      "Bank: {{user.bank_name}} — Account: {{user.bank_account}}",
      "NPWP: {{user.npwp}}",
    ].join("\n"),
  },
  {
    id: "kyc-prefill",
    title: "Exchange KYC prefill",
    destination: "kraken.com",
    template: [
      "KYC PREFILL",
      "Legal name: {{user.full_name}}",
      "DOB: {{user.date_of_birth}}",
      "National ID (KTP): {{user.ktp_no}}",
      "Residential address: {{user.address}}",
    ].join("\n"),
  },
];

export function getTemplate(id: string): JobTemplate {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error(`unknown template "${id}"`);
  return t;
}
