/**
 * Live Terminal 3 Network adapter.
 *
 * Follows the official ADK quickstart (docs.terminal3.io/developers/adk/
 * get-started/quickstart) step for step:
 *   1. Load the WASM component (all client-side crypto runs inside it).
 *   2. Derive the Ethereum address from the API key — the key itself never
 *      leaves this machine; it only signs the login challenge.
 *   3. handshake() → authenticate() → read the DID back from the session
 *      (never constructed or hardcoded, per the docs).
 *   4. Build a TenantClient around that tenantDid and confirm with me().
 *
 * The API key comes from the claim page (https://www.terminal3.io/
 * claim-page — self-serve, sign in with a work email, key + test credits
 * issued instantly) and is read from the T3N_API_KEY environment variable
 * or the gitignored .keys/t3n_api_key file. It is never committed.
 *
 * In live mode the VaultFill dataset moves into a tenant KV map and the
 * enclave's fill runs as a registered TEE contract; the grant checks in
 * grants.ts map onto T3 delegation grants. Until a key is configured,
 * VaultFill runs in local mode with identical semantics (see enclave.ts).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function loadApiKey(): string | null {
  if (process.env.T3N_API_KEY) return process.env.T3N_API_KEY.trim();
  const keyFile = join(process.cwd(), ".keys", "t3n_api_key");
  if (existsSync(keyFile)) return readFileSync(keyFile, "utf8").trim();
  return null;
}

export interface T3Session {
  tenantDid: string;
  environment: string;
}

/**
 * Connect to the live T3 Network. Throws with a plain-language message if
 * no API key is configured — callers should fall back to local mode.
 */
export async function connectT3(): Promise<T3Session> {
  const apiKey = loadApiKey();
  if (!apiKey) {
    throw new Error(
      "No T3N API key configured. Claim one at https://www.terminal3.io/claim-page " +
        "and save it to .keys/t3n_api_key (or set T3N_API_KEY). Running in local mode meanwhile.",
    );
  }

  const {
    T3nClient,
    TenantClient,
    setEnvironment,
    getNodeUrl,
    loadWasmComponent,
    resolveTrustAnchor,
    eth_get_address,
    metamask_sign,
    createEthAuthInput,
  } = await import("@terminal3/t3n-sdk");

  const env = (process.env.T3N_ENV ?? "sandbox") as "sandbox" | "production";
  setEnvironment(env);
  const wasmComponent = await loadWasmComponent();
  const address = eth_get_address(apiKey);

  const t3n = new T3nClient({
    baseUrl: getNodeUrl(),
    trustAnchor: await resolveTrustAnchor(env),
    wasmComponent,
    handlers: {
      EthSign: metamask_sign(address, undefined, apiKey),
    },
  });

  await t3n.handshake();
  const did = await t3n.authenticate(createEthAuthInput(address));
  const tenantDid = did.value;

  const tenant = new TenantClient({
    t3n,
    baseUrl: getNodeUrl(),
    tenantDid,
  });
  await tenant.tenant.me(); // throws if the session is not actually usable

  return { tenantDid, environment: env };
}
