// Technical proof: pays a muxed contract (W...) address in real Testnet USDC
// and reads the order identifier back out of the resulting event.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Address, Operation, StrKey, encodeMuxedContractAddress, extractBaseAddress, scValToNative,
} from '@stellar/stellar-sdk';
import { USDC, USDC_SAC, account, ensureUsdc, explorer, invoke, root, passphrase, server, transferOp } from './testnet.mjs';

const vaultBalance = async (vault) => {
  const res = await server.getAssetBalance(vault, USDC, passphrase);
  return BigInt(res.balanceEntry?.amount ?? 0);
};

const merchant = await account('merchant');
const customer = await account('customer');
await ensureUsdc(customer, 50);
console.log('merchant', merchant.publicKey(), '\ncustomer', customer.publicKey(), '\nUSDC contract', USDC_SAC);

const wasm = readFileSync(join(root, 'contracts/target/wasm32v1-none/release/ordertag_vault.wasm'));
const upload = await invoke(merchant, Operation.uploadContractWasm({ wasm }));
const wasmHash = scValToNative(upload.returnValue);
console.log('wasm hash', Buffer.from(wasmHash).toString('hex'), '\n  upload tx', explorer(upload.hash));

const deploy = await invoke(merchant, Operation.createCustomContract({
  address: new Address(merchant.publicKey()), wasmHash, salt: randomBytes(32),
  constructorArgs: [new Address(merchant.publicKey()).toScVal(), new Address(USDC_SAC).toScVal()],
}));
const vault = Address.fromScVal(deploy.returnValue).toString();
console.log('vault', vault, '\n  deploy tx', explorer(deploy.hash));

const muxedId = randomBytes(8).readBigUInt64BE();
const w = encodeMuxedContractAddress(vault, muxedId.toString());
assert(StrKey.isValidMuxedContract(w));
assert.equal(extractBaseAddress(w), vault);
console.log('muxed id', muxedId.toString(), '\nW address', w);

const amount = 12_500_000n; // 1.25 USDC
const before = await vaultBalance(vault);
const pay = await invoke(customer, transferOp(USDC_SAC, customer.publicKey(), w, amount));
console.log('payment tx', explorer(pay.hash), 'ledger', pay.ledger);

const { events } = await server.getEvents({
  startLedger: pay.ledger, endLedger: pay.ledger + 1,
  filters: [{ type: 'contract', topics: [['AAAADwAAAAh0cmFuc2Zlcg==', '*', new Address(vault).toScVal().toXDR('base64'), '**']] }],
});
const event = events.find((e) => e.txHash === pay.hash);
assert(event, 'transfer event not returned by getEvents');
const topics = event.topic.map(scValToNative);
const data = scValToNative(event.value);
console.log('event', event.id, 'from', event.contractId.toString(), topics, data);
assert.equal(event.contractId.toString(), USDC_SAC);
assert.equal(topics[2], vault);
assert.equal(data.to_muxed_id, muxedId);
assert.equal(data.amount, amount);

const after = await vaultBalance(vault);
assert.equal(after - before, amount);
console.log('vault balance', before, '->', after, '\nunsigned XDR', pay.unsignedXdr, '\nPROOF PASSED');
