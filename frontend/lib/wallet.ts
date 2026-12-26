import { getNetworkDetails, isConnected, requestAccess, signTransaction } from "@stellar/varial-sdk";
import { api } from "./api";
import { isDemoAddress, signWithDemo } from "./demo-wallet";
import { shorten } from "./format";

const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";

export const WALLET_INSTALL_URL = "https://chromewebstore.google.com/detail/bcacfldlkkdogcmkkibnjlakofdplcbk";
/** First release whose bundled SDK can read W... addresses. */
export const WALLET_MIN_VERSION = "5.52";

export class WalletMissingError extends Error {
  constructor() {
    super("No wallet found in this browser. Install Varial (formerly Freighter), then reload this page.");
  }
}

export async function connectWallet(): Promise<string> {
  const { isConnected: installed } = await isConnected();
  if (!installed) throw new WalletMissingError();
  const access = await requestAccess();
  if (access.error || !access.address) throw new Error(access.error?.message ?? "The wallet did not share an address.");
  const network = await getNetworkDetails();
  if (network.error) throw new Error(network.error.message);
  if (network.networkPassphrase !== TESTNET_PASSPHRASE) {
    throw new Error("Your wallet is on a different network. Switch it to Test Net and connect again.");
  }
  return access.address;
}

/** Connects the wallet that owns the merchant's vault. */
export async function connectOwner(owner: string): Promise<string> {
  if (isDemoAddress(owner)) return owner;
  const wallet = await connectWallet();
  if (wallet !== owner) throw new Error(`Switch your wallet to the authorized account, ${shorten(owner, 4)}.`);
  return wallet;
}

async function sign(xdr: string, address: string): Promise<string> {
  if (isDemoAddress(address)) return signWithDemo(xdr, address);
  const signed = await signTransaction(xdr, { networkPassphrase: TESTNET_PASSPHRASE, address });
  if (signed.error || !signed.signedTxXdr) {
    throw new Error(signed.error?.message ?? "The wallet did not sign the transaction.");
  }
  if (signed.signerAddress && signed.signerAddress !== address) {
    throw new Error("The wallet signed with a different account. Reconnect and try again.");
  }
  return signed.signedTxXdr;
}

interface Submission {
  hash: string;
  status: "SUCCESS" | "PENDING";
}

/**
 * Has the server build a transaction, asks the wallet to sign it, and sends it
 * back for submission. `path` must expose `/prepare` and `/submit`.
 */
export async function signAndSubmit(path: string, address: string, body: object, onSigned?: () => void): Promise<Submission> {
  const { xdr } = await api<{ xdr: string }>(`${path}/prepare`, { body });
  const signedXdr = await sign(xdr, address);
  onSigned?.();
  // Resubmitting the same signed transaction is safe, so use it to wait for slow ledgers.
  let result: Submission = { hash: "", status: "PENDING" };
  for (let attempt = 0; attempt < 3 && result.status === "PENDING"; attempt++) {
    result = await api<Submission>(`${path}/submit`, { body: { ...body, signedXdr } });
  }
  return result;
}
