/**
 * A throwaway Testnet wallet for trying OrderTag without a browser extension.
 * Its key is created in this browser, stays in this browser, and is only ever
 * used on Testnet. The Stellar SDK is loaded only when a demo wallet is used.
 */
const TESTNET = "Test SDF Network ; September 2015";
const HORIZON = "https://horizon-testnet.stellar.org";
const RPC = "https://soroban-testnet.stellar.org";
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const STARTING_USDC = 100;

export type DemoRole = "merchant" | "customer";
const roles: DemoRole[] = ["merchant", "customer"];
const storageKey = (role: DemoRole) => `ordertag-demo-${role}`;

interface StoredWallet {
  address: string;
  secret: string;
}

function stored(role: DemoRole): StoredWallet | null {
  try {
    return JSON.parse(localStorage.getItem(storageKey(role)) ?? "null");
  } catch {
    return null;
  }
}

const findDemo = (address: string) => roles.map(stored).find((w) => w?.address === address);
export const isDemoAddress = (address: string | null) => Boolean(address && findDemo(address));

async function accountState(address: string) {
  const response = await fetch(`${HORIZON}/accounts/${address}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Stellar Testnet is not responding. Try again in a moment.");
  const { balances } = (await response.json()) as { balances: { asset_code?: string; asset_issuer?: string; balance: string }[] };
  const usdc = balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === USDC_ISSUER);
  return { usdc: usdc ? Number(usdc.balance) : null };
}

/**
 * Creates the demo wallet if needed and tops it up: free XLM from Friendbot,
 * then test USDC bought with it on Stellar's Testnet exchange.
 */
export async function openDemoWallet(role: DemoRole, minimumUsdc = 0): Promise<string> {
  const sdk = await import("@stellar/stellar-sdk");
  let wallet = stored(role);
  if (!wallet) {
    const keypair = sdk.Keypair.random();
    wallet = { address: keypair.publicKey(), secret: keypair.secret() };
    localStorage.setItem(storageKey(role), JSON.stringify(wallet));
  }
  let state = await accountState(wallet.address);
  if (!state) {
    const funded = await fetch(`https://friendbot.stellar.org/?addr=${wallet.address}`);
    // A repeated request is refused although the account exists, so look again before giving up.
    state = await accountState(wallet.address);
    if (!state) throw new Error(`The Testnet faucet could not fund the demo wallet (${funded.status}). Try again in a minute.`);
  }
  if (state.usdc !== null && state.usdc >= minimumUsdc) return wallet.address;

  const usdc = new sdk.Asset("USDC", USDC_ISSUER);
  const horizon = new sdk.Horizon.Server(HORIZON);
  const transaction = new sdk.TransactionBuilder(await horizon.loadAccount(wallet.address), { fee: "10000", networkPassphrase: TESTNET });
  if (state.usdc === null) transaction.addOperation(sdk.Operation.changeTrust({ asset: usdc }));
  if (minimumUsdc > 0) {
    transaction.addOperation(
      sdk.Operation.pathPaymentStrictReceive({
        sendAsset: sdk.Asset.native(),
        sendMax: "5000",
        destination: wallet.address,
        destAsset: usdc,
        destAmount: String(Math.max(STARTING_USDC, Math.ceil(minimumUsdc))),
        path: [],
      }),
    );
  }
  const built = transaction.setTimeout(120).build();
  built.sign(sdk.Keypair.fromSecret(wallet.secret));
  await horizon.submitTransaction(built).catch(() => {
    throw new Error("The demo wallet could not get test USDC. Try again in a minute.");
  });
  return wallet.address;
}

/** Signs with the demo key for `address`. */
export async function signWithDemo(xdr: string, address: string): Promise<string> {
  const { Keypair, TransactionBuilder } = await import("@stellar/stellar-sdk");
  const transaction = TransactionBuilder.fromXdr(xdr, TESTNET);
  transaction.sign(Keypair.fromSecret(findDemo(address)!.secret));
  return transaction.toXdr();
}

/** Pays an order wrongly on purpose, straight to its address, as a customer might by hand. */
export async function sendMistake(address: string, paymentAddress: string, asset: "XLM" | "USDC", amount: string): Promise<string> {
  const sdk = await import("@stellar/stellar-sdk");
  const server = new sdk.rpc.Server(RPC);
  const token = asset === "XLM" ? sdk.Asset.native() : new sdk.Asset("USDC", USDC_ISSUER);
  const operation = sdk.Operation.invokeContractFunction({
    contract: token.contractId(TESTNET),
    function: "transfer",
    args: [
      new sdk.Address(address).toScVal(),
      new sdk.Address(paymentAddress).toScVal(),
      sdk.nativeToScVal(BigInt(Math.round(Number(amount) * 1e7)), { type: "i128" }),
    ],
  });
  const draft = new sdk.TransactionBuilder(await server.getAccount(address), { fee: "10000", networkPassphrase: TESTNET })
    .addOperation(operation)
    .setTimeout(120)
    .build();
  const transaction = await server.prepareTransaction(draft);
  transaction.sign(sdk.Keypair.fromSecret(findDemo(address)!.secret));
  const sent = await server.sendTransaction(transaction);
  if (sent.status !== "PENDING") throw new Error("Stellar did not accept the transaction. Try again in a moment.");
  const result = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (result.status !== "SUCCESS") throw new Error("The transaction did not go through. Try again in a moment.");
  return sent.hash;
}
