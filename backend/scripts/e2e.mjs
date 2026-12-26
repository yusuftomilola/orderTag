// End-to-end test against Stellar Testnet and the database in .env.
// Starts its own API, so stop any other instance first: one case needs the API
// to be down while a payment lands. A local key signs in place of a browser wallet.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { Asset, StrKey, TransactionBuilder, extractBaseAddress } from '@stellar/stellar-sdk';
import dotenv from 'dotenv';
import pg from 'pg';
import { USDC_SAC, account, ensureUsdc, explorer, horizon, invoke, passphrase, root, transferOp, usdcBalance } from './testnet.mjs';

dotenv.config({ path: join(root, 'backend/.env'), quiet: true });
const PORT = 4010;
const base = `http://localhost:${PORT}/api`;
const db = new pg.Client(process.env.DATABASE_URL);
await db.connect();
let api;

async function startApi() {
  api = spawn(process.execPath, [join(root, 'backend/dist/main.js')], {
    cwd: join(root, 'backend'), env: { ...process.env, PORT }, stdio: ['ignore', 'ignore', 'inherit'],
  });
  await until('API to start', () => fetch(`${base}/health`).then((r) => r.ok, () => false));
}
const stopApi = () => new Promise((resolve) => { api.once('exit', resolve); api.kill(); });

async function until(what, check, seconds = 90) {
  for (const deadline = Date.now() + seconds * 1000; Date.now() < deadline; ) {
    const value = await check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

function client() {
  let cookie = '';
  return async (method, path, body, expected = 'ok') => {
    const res = await fetch(base + path, {
      method, headers: { 'content-type': 'application/json', cookie }, body: body && JSON.stringify(body),
    });
    cookie = res.headers.getSetCookie()[0]?.split(';')[0] ?? cookie;
    const json = await res.json().catch(() => null);
    if (expected === 'ok') assert(res.ok, `${method} ${path}: ${res.status} ${JSON.stringify(json)}`);
    else assert.equal(res.status, expected, `${method} ${path}: ${JSON.stringify(json)}`);
    return json;
  };
}

const sign = (xdr, keypair) => {
  const tx = TransactionBuilder.fromXdr(xdr, passphrase);
  tx.sign(keypair);
  return tx.toXdr();
};
const pass = (name, hash) => console.log(`PASS  ${name}${hash ? `\n      ${explorer(hash)}` : ''}`);

const [owner, customer, stranger] = [await account('merchant'), await account('customer'), await account('stranger')];
await ensureUsdc(customer, 50);
await ensureUsdc(owner, 1);

const run = Date.now().toString(36);
const [merchant, other, visitor] = [client(), client(), client()];
let n = 0;
const createOrder = (amount) =>
  merchant('POST', '/orders', { orderReference: `E2E-${run}-${++n}`, description: 'End-to-end test order', amount });
const payDirect = async (order, amount, token = USDC_SAC) =>
  (await invoke(customer, transferOp(token, customer.publicKey(), order.paymentAddress, amount))).hash;
const xlmBalance = async (address) =>
  Number((await horizon.loadAccount(address)).balances.find((b) => b.asset_type === 'native').balance);
const orderWhen = (id, check, what) =>
  until(what, async () => { const o = await merchant('GET', `/orders/${id}`); return check(o) && o; });

try {
  await startApi();

  await visitor('GET', '/orders', undefined, 401);
  await merchant('POST', '/auth/register', { businessName: 'E2E Tickets', email: `e2e-${run}@example.com`, password: 'correct-horse-battery' });
  await other('POST', '/auth/register', { businessName: 'Other Shop', email: `other-${run}@example.com`, password: 'correct-horse-battery' });
  await visitor('POST', '/auth/login', { email: `e2e-${run}@example.com`, password: 'wrong-password' }, 401);
  await merchant('POST', '/orders', { orderReference: 'x', description: 'x', amount: '1' }, 400);
  pass('registration, login and route protection');

  const deploy = await merchant('POST', '/vault/deploy/prepare', { wallet: owner.publicKey() });
  const deployed = await merchant('POST', '/vault/deploy/submit', { signedXdr: sign(deploy.xdr, owner) });
  const vault = await merchant('GET', '/vault');
  assert(StrKey.isValidContract(vault.address));
  assert.equal(vault.walletAddress, owner.publicKey());
  pass(`merchant deployed vault ${vault.address}`, deployed.hash);

  const order = await createOrder('1');
  assert(StrKey.isValidMuxedContract(order.paymentAddress));
  assert.equal(extractBaseAddress(order.paymentAddress), vault.address);
  await other('GET', `/orders/${order.id}`, undefined, 404);
  await merchant('POST', '/orders', { orderReference: order.orderReference, description: 'x', amount: '1' }, 409);
  for (const amount of ['0', '-1', '0.00000001', '1e3']) {
    await merchant('POST', '/orders', { orderReference: `bad-${amount}`, description: 'x', amount }, 400);
  }
  pass(`order created with address ${order.paymentAddress}`);

  const pay = await visitor('POST', `/checkout/${order.id}/prepare`, { payer: customer.publicKey() });
  await visitor('POST', `/checkout/${order.id}/submit`, { signedXdr: pay.xdr }, 400);
  const cheaper = await createOrder('0.01');
  const cheaperPay = await visitor('POST', `/checkout/${cheaper.id}/prepare`, { payer: customer.publicKey() });
  await visitor('POST', `/checkout/${order.id}/submit`, { signedXdr: sign(cheaperPay.xdr, customer) }, 400);
  assert.equal((await merchant('GET', `/orders/${order.id}`)).status, 'PENDING');
  pass('unsigned and mismatched transactions are refused');

  const signedXdr = sign(pay.xdr, customer);
  const paid = await visitor('POST', `/checkout/${order.id}/submit`, { signedXdr });
  const done = await orderWhen(order.id, (o) => o.status === 'PAID', 'order to be paid');
  assert.equal(done.payments[0].transactionHash, paid.hash);
  assert.equal(done.payments[0].muxedId, order.muxedId);
  assert.equal((await visitor('GET', `/checkout/${order.id}`)).status, 'PAID');
  pass('checkout payment verified and matched', paid.hash);

  await visitor('POST', `/checkout/${order.id}/submit`, { signedXdr });
  assert.equal((await merchant('GET', `/orders/${order.id}`)).payments.length, 1);
  pass('resubmitting the same payment records nothing new');

  const again = await payDirect(order, 10_000_000n);
  const twice = await orderWhen(order.id, (o) => o.payments.length === 2, 'second payment');
  assert.deepEqual(twice.payments.map((p) => p.outcome).sort(), ['ACCEPTED', 'DUPLICATE']);
  assert.equal(twice.status, 'PAID');
  pass('second payment flagged as duplicate', again);

  const short = await createOrder('2');
  const shortHash = await payDirect(short, 19_999_999n);
  const flagged = await orderWhen(short.id, (o) => o.status === 'EXCEPTION', 'wrong amount exception');
  assert.equal(flagged.payments[0].outcome, 'WRONG_AMOUNT');
  pass('wrong amount is an exception', shortHash);
  const topUp = await payDirect(short, 20_000_000n);
  await orderWhen(short.id, (o) => o.status === 'PAID', 'corrected payment');
  pass('a later correct payment still completes the order', topUp);
  await merchant('POST', `/payments/${flagged.payments[0].id}/resolve`);
  await other('POST', `/payments/${flagged.payments[0].id}/resolve`, undefined, 404);

  const wrong = await createOrder('1');
  const wrongHash = await payDirect(wrong, 10_000_000n, Asset.native().contractId(passphrase));
  const wrongSeen = await orderWhen(wrong.id, (o) => o.status === 'EXCEPTION', 'wrong asset exception');
  assert.equal(wrongSeen.payments[0].outcome, 'WRONG_ASSET');
  assert.equal(wrongSeen.payments[0].assetCode, 'XLM');
  assert.equal(wrongSeen.payments[0].amount, '1.00');
  assert.deepEqual(wrongSeen.payments[0].expected, { amount: '1.00', assetCode: 'USDC' });
  pass('wrong asset (XLM) is an exception', wrongHash);

  // Refunds: the merchant's wallet returns exactly what was sent, to whoever sent it.
  const refund = async (payment) => {
    const { xdr } = await merchant('POST', `/payments/${payment.id}/refund/prepare`);
    const signed = { signedXdr: sign(xdr, owner) };
    const { hash } = await merchant('POST', `/payments/${payment.id}/refund/submit`, signed);
    return { hash, signed, xdr };
  };
  const mistaken = await createOrder('4');
  const xlmBefore = await xlmBalance(customer.publicKey());
  await payDirect(mistaken, 30_000_000n, Asset.native().contractId(passphrase));
  await payDirect(mistaken, 10_000_000n);
  const both = await orderWhen(mistaken.id, (o) => o.payments.length === 2, 'two wrong payments');
  const [xlm, usdc] = ['WRONG_ASSET', 'WRONG_AMOUNT'].map((k) => both.payments.find((p) => p.outcome === k));
  await other('POST', `/payments/${xlm.id}/refund/prepare`, undefined, 404);
  const accepted = twice.payments.find((p) => p.outcome === 'ACCEPTED');
  await merchant('POST', `/payments/${accepted.id}/refund/prepare`, undefined, 400);

  const first = await refund(xlm);
  assert((await xlmBalance(customer.publicKey())) > xlmBefore - 1, 'the 3 XLM came back');
  assert.equal((await merchant('GET', `/orders/${mistaken.id}`)).status, 'EXCEPTION', 'one wrong payment is left');
  await merchant('POST', `/payments/${xlm.id}/refund/prepare`, undefined, 409);
  await merchant('POST', `/payments/${xlm.id}/refund/submit`, first.signed, 409);
  await merchant('POST', `/payments/${usdc.id}/refund/submit`, first.signed, 400);
  pass('wrong token refunded to its sender, once', first.hash);

  // Two refunds of the same payment, signed separately and sent together.
  const usdcBefore = Number(await usdcBalance(customer.publicKey()));
  const a = await merchant('POST', `/payments/${usdc.id}/refund/prepare`);
  const b = TransactionBuilder.cloneFrom(TransactionBuilder.fromXdr(a.xdr, passphrase), { fee: '2000000' }).build().toXdr();
  const send = (xdr) => merchant('POST', `/payments/${usdc.id}/refund/submit`, { signedXdr: sign(xdr, owner) });
  const results = await Promise.allSettled([send(a.xdr), send(b)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const clean = await merchant('GET', `/orders/${mistaken.id}`);
  assert.equal(clean.status, 'PENDING');
  assert(clean.payments.every((p) => p.refundedAt && p.resolvedAt));
  assert.equal(Number(await usdcBalance(customer.publicKey())).toFixed(7), (usdcBefore + 1).toFixed(7));
  assert.equal((await visitor('GET', `/checkout/${mistaken.id}`)).payment.refundTransactionHash !== null, true);
  pass('two refunds sent at once pay out only once', results.find((r) => r.value)?.value.hash);

  await payDirect(mistaken, 40_000_000n);
  await orderWhen(mistaken.id, (o) => o.status === 'PAID', 'payment after refunds');
  pass('the order can still be paid after its refunds');

  // As if the API had stopped between sending a refund and recording the result.
  const cut = await createOrder('6');
  await payDirect(cut, 10_000_000n);
  const { payments: [cutPayment] } = await orderWhen(cut.id, (o) => o.status === 'EXCEPTION', 'exception');
  const cutRefund = await refund(cutPayment);
  await db.query('UPDATE payments SET refunded_at = NULL, resolved_at = NULL WHERE id = $1', [cutPayment.id]);
  await db.query(`UPDATE orders SET status = 'EXCEPTION' WHERE id = $1`, [cut.id]);
  await orderWhen(cut.id, (o) => o.status === 'PENDING' && o.payments[0].refundedAt, 'refund to be confirmed later');
  pass('an interrupted refund is confirmed from Stellar', cutRefund.hash);

  const late = await createOrder('0.5');
  await db.query(`UPDATE orders SET expires_at = now() - interval '1 minute' WHERE id = $1`, [late.id]);
  await orderWhen(late.id, (o) => o.status === 'EXPIRED', 'order to expire');
  await visitor('POST', `/checkout/${late.id}/prepare`, { payer: customer.publicKey() }, 400);
  const lateHash = await payDirect(late, 5_000_000n);
  const lateSeen = await orderWhen(late.id, (o) => o.status === 'EXCEPTION', 'late payment exception');
  assert.equal(lateSeen.payments[0].outcome, 'LATE');
  pass('payment after expiry is an exception', lateHash);

  const offline = await createOrder('0.75');
  await stopApi();
  const offlineHash = await payDirect(offline, 7_500_000n);
  await new Promise((r) => setTimeout(r, 12_000));
  await startApi();
  await orderWhen(offline.id, (o) => o.status === 'PAID', 'recovery after downtime');
  pass('payment made while the API was down is recovered', offlineHash);

  const count = async () => (await db.query('SELECT count(*)::int AS n FROM payments')).rows[0].n;
  const before = await count();
  await stopApi();
  const { rows: [{ last_ledger: head }] } = await db.query('SELECT last_ledger FROM sync_state');
  await db.query('UPDATE sync_state SET last_ledger = last_ledger - 150');
  await startApi();
  await until('rescan', async () => (await db.query('SELECT last_ledger FROM sync_state')).rows[0].last_ledger > head);
  assert.equal(await count(), before);
  pass('rescanning old ledgers creates no duplicates');

  const request = { to: owner.publicKey(), amount: '1.5' };
  const balance = Number((await merchant('GET', '/vault')).balance);
  const prepared = await merchant('POST', '/vault/withdraw/prepare', request);
  await merchant('POST', '/vault/withdraw/submit', { ...request, amount: '1', signedXdr: sign(prepared.xdr, owner) }, 400);
  await merchant('POST', '/vault/withdraw/prepare', { ...request, amount: '999999' }, 400);
  await other('POST', '/vault/withdraw/prepare', request, 400);
  const withdrawn = await merchant('POST', '/vault/withdraw/submit', { ...request, signedXdr: sign(prepared.xdr, owner) });
  const history = await until('withdrawal record', async () => {
    const v = await merchant('GET', '/vault');
    return v.withdrawals.some((w) => !w.isRefund) && v;
  });
  assert.equal(history.withdrawals.find((w) => !w.isRefund).transactionHash, withdrawn.hash);
  assert.equal(Number(history.balance).toFixed(7), (balance - 1.5).toFixed(7));
  pass('owner withdrew 1.50 USDC', withdrawn.hash);

  const misplaced = await merchant('GET', '/vault/other-tokens');
  assert.deepEqual([misplaced.canRecover, misplaced.tokens.length, misplaced.tokens[0].code, misplaced.tokens[0].amount], [true, 1, 'XLM', '1.00']);
  const rescue = { token: misplaced.tokens[0].token, amountAtomic: misplaced.tokens[0].amountAtomic };
  const rescueTx = await merchant('POST', '/vault/recover/prepare', rescue);
  const rescued = await merchant('POST', '/vault/recover/submit', { ...rescue, signedXdr: sign(rescueTx.xdr, owner) });
  await until('empty list', async () => (await merchant('GET', '/vault/other-tokens')).tokens.length === 0);
  pass('owner recovered XLM sent by mistake', rescued.hash);

  const fresh = await account(`fresh-${run}`);
  const address = fresh.publicKey();
  assert.equal((await visitor('POST', '/wallet/balance', { address })).usdc, null);
  const trust = await visitor('POST', '/wallet/trustline/prepare', { address });
  await visitor('POST', '/wallet/trustline/submit', { signedXdr: trust.xdr }, 400);
  await visitor('POST', '/wallet/trustline/submit', { signedXdr: signedXdr }, 400);
  const trusted = await visitor('POST', '/wallet/trustline/submit', { signedXdr: sign(trust.xdr, fresh) });
  await until('trustline', async () => (await visitor('POST', '/wallet/balance', { address })).usdc === '0.00');
  pass('a new wallet can add USDC', trusted.hash);

  const { Operation, Address, nativeToScVal } = await import('@stellar/stellar-sdk');
  await assert.rejects(invoke(stranger, Operation.invokeContractFunction({
    contract: vault.address, function: 'withdraw',
    args: [new Address(stranger.publicKey()).toScVal(), nativeToScVal(1n, { type: 'i128' })],
  })));
  await assert.rejects(invoke(stranger, Operation.invokeContractFunction({
    contract: vault.address, function: 'recover',
    args: [new Address(rescue.token).toScVal(), new Address(stranger.publicKey()).toScVal(), nativeToScVal(1n, { type: 'i128' })],
  })));
  pass('another wallet cannot withdraw or recover');

  const summary = await merchant('GET', '/dashboard');
  assert.equal(summary.paidOrders, 4);
  assert.equal(summary.collected, '7.75');
  assert.equal(summary.openExceptions, 3);
  pass('dashboard totals match');
  console.log('\nALL END-TO-END CHECKS PASSED');
} finally {
  api?.kill();
  await db.end();
}
