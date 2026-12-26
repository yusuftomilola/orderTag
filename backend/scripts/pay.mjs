// Pays an order through its public checkout API with the throwaway customer account.
// Usage: node scripts/pay.mjs <order id> [web url]
import { TransactionBuilder } from '@stellar/stellar-sdk';
import { account, ensureUsdc, explorer, passphrase } from './testnet.mjs';

const [id, web = 'http://localhost:3000'] = process.argv.slice(2);
if (!id) throw new Error('Usage: node scripts/pay.mjs <order id> [web url]');
const call = async (path, body) => {
  const res = await fetch(`${web}/api/checkout/${id}${path}`, body && {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message);
  return json;
};
const customer = await account('customer');
await ensureUsdc(customer, Number((await call('')).amount));
const { xdr } = await call('/prepare', { payer: customer.publicKey() });
const tx = TransactionBuilder.fromXdr(xdr, passphrase);
tx.sign(customer);
const { hash } = await call('/submit', { signedXdr: tx.toXdr() });
console.log((await call('')).status, explorer(hash));
