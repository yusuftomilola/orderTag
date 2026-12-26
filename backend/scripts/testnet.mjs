// Shared helpers for the Testnet scripts. Keys are throwaway Testnet accounts
// kept in the git-ignored .stellar directory.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Address, Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, rpc,
} from '@stellar/stellar-sdk';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const server = new rpc.Server('https://soroban-testnet.stellar.org');
export const horizon = new Horizon.Server('https://horizon-testnet.stellar.org');
export const passphrase = Networks.TESTNET;
export const USDC = new Asset('USDC', 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');
export const USDC_SAC = USDC.contractId(passphrase);
export const explorer = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;

/** Loads a named throwaway account, creating and funding it on first use. */
export async function account(name) {
  const file = join(root, '.stellar', 'testnet-keys.json');
  const keys = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  if (!keys[name]) {
    keys[name] = Keypair.random().secret();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(keys, null, 2));
  }
  const keypair = Keypair.fromSecret(keys[name]);
  const exists = await horizon.loadAccount(keypair.publicKey()).then(() => true, () => false);
  if (!exists) {
    const res = await fetch(`https://friendbot.stellar.org/?addr=${keypair.publicKey()}`);
    if (!res.ok) throw new Error(`Friendbot failed: ${res.status} ${await res.text()}`);
  }
  return keypair;
}

export async function submitClassic(keypair, ...operations) {
  const source = await horizon.loadAccount(keypair.publicKey());
  const builder = new TransactionBuilder(source, { fee: '10000', networkPassphrase: passphrase });
  operations.forEach((op) => builder.addOperation(op));
  const tx = builder.setTimeout(120).build();
  tx.sign(keypair);
  return horizon.submitTransaction(tx);
}

export async function usdcBalance(publicKey) {
  const { balances } = await horizon.loadAccount(publicKey);
  return balances.find((b) => b.asset_code === 'USDC' && b.asset_issuer === USDC.issuer)?.balance;
}

/** Opens a USDC trustline and buys USDC with Testnet XLM on the Stellar DEX. */
export async function ensureUsdc(keypair, minimum) {
  const balance = await usdcBalance(keypair.publicKey());
  if (balance === undefined) await submitClassic(keypair, Operation.changeTrust({ asset: USDC }));
  if (Number(balance ?? 0) >= minimum) return;
  await submitClassic(keypair, Operation.pathPaymentStrictReceive({
    sendAsset: Asset.native(), sendMax: '5000', destination: keypair.publicKey(),
    destAsset: USDC, destAmount: String(minimum), path: [],
  }));
}

/** Simulates, signs, submits and waits for one Soroban operation. */
export async function invoke(keypair, operation) {
  const source = await server.getAccount(keypair.publicKey());
  const raw = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: passphrase })
    .addOperation(operation).setTimeout(120).build();
  const tx = await server.prepareTransaction(raw);
  tx.sign(keypair);
  const sent = await server.sendTransaction(tx);
  if (sent.status === 'ERROR') throw new Error(`Rejected: ${sent.errorResult?.toXDR('base64')}`);
  const result = await server.pollTransaction(sent.hash, { attempts: 40 });
  if (result.status !== 'SUCCESS') throw new Error(`Transaction ${sent.hash}: ${result.status}`);
  return { ...result, hash: sent.hash, unsignedXdr: raw.toXDR() };
}

export const transferOp = (token, from, to, amountAtomic) => Operation.invokeContractFunction({
  contract: token, function: 'transfer',
  args: [new Address(from).toScVal(), new Address(to).toScVal(), nativeToScVal(amountAtomic, { type: 'i128' })],
});
