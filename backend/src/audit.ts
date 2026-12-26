import { DataSource } from 'typeorm';
import { databaseOptions } from './database/options';
import { Merchant, Order, Payment, Withdrawal } from './database/entities';
import { classify } from './payments/classify';
import { vaultEvents } from './payments/vault-events';
import { decodeEvent } from './stellar/events';
import { StellarService } from './stellar/stellar.service';

/**
 * Read-only check of every order against Stellar. Replays all vault transfers
 * that RPC still has and compares the result with what the database says.
 */
async function audit() {
  const db = await new DataSource({ ...databaseOptions, migrationsRun: false }).initialize();
  const stellar = new StellarService();
  const say = (line: string) => console.log(`[audit] ${line}`);
  const problems: string[] = [];

  const merchants = await db.getRepository(Merchant).find();
  const orders = await db.getRepository(Order).find({ order: { createdAt: 'ASC' } });
  // Read the chain position first, so payments that land during the audit are ignored.
  const { sequence: latest } = await stellar.server.getLatestLedger();
  // RPC drops old ledgers continuously, so stay clear of the edge.
  const start = (await stellar.server.getHealth()).oldestLedger + 500;
  const payments = new Map((await db.getRepository(Payment).find()).map((p) => [p.eventId, p]));
  const withdrawals = new Map((await db.getRepository(Withdrawal).find()).map((w) => [w.eventId, w]));

  const vaults = new Map(merchants.filter((m) => m.vaultContractAddress).map((m) => [m.vaultContractAddress!, m]));
  const events = [];
  for await (const raw of vaultEvents(stellar.server, [...vaults.keys()], start, latest - 2)) {
    const event = decodeEvent(raw);
    if (event && (await stellar.transactionContainsEvent(raw))) events.push(event);
  }
  events.sort((a, b) => a.eventId.localeCompare(b.eventId));

  const ordersByMuxedId = new Map(orders.map((o) => [o.muxedId, o]));
  const paid = new Set<string>();
  const received = new Set<string>();
  const balances = new Map<string, bigint>();
  const add = (vault: string, amount: bigint) => balances.set(vault, (balances.get(vault) ?? 0n) + amount);
  const seen = new Set<string>();
  // Older activity can no longer be replayed, so take it from the database and say so.
  const older = [...payments.values()].filter((p) => p.ledgerSequence < start);
  for (const p of older) {
    if (p.orderId && !p.refundedAt) received.add(p.orderId);
    if (p.orderId && p.outcome === 'ACCEPTED') paid.add(p.orderId);
    const usdc = p.assetContractAddress === vaults.get(p.destinationContractAddress)?.assetContractAddress;
    if (usdc) add(p.destinationContractAddress, BigInt(p.amountAtomic));
  }
  for (const w of withdrawals.values()) {
    const vault = merchants.find((m) => m.id === w.merchantId)?.vaultContractAddress;
    if (vault && w.ledgerSequence < start) add(vault, -BigInt(w.amountAtomic));
  }
  if (older.length) say(`${older.length} payments are too old to replay; only their totals are checked`);
  for (const event of events) {
    seen.add(event.eventId);
    if (event.kind === 'withdraw') {
      add(event.contract, -event.amount);
      const saved = withdrawals.get(event.eventId);
      if (!saved || BigInt(saved.amountAtomic) !== event.amount) problems.push(`Withdrawal ${event.transactionHash}`);
      continue;
    }
    const merchant = vaults.get(event.to);
    if (!merchant) continue;
    const match = event.muxedId ? ordersByMuxedId.get(event.muxedId) : undefined;
    const order = match?.merchantId === merchant.id ? match : null;
    if (event.contract === merchant.assetContractAddress) {
      add(event.to, event.amount);
    } else if (!order) continue;

    const expected = classify(event, order && { ...order, status: paid.has(order.id) ? 'PAID' : 'PENDING' });
    const saved = payments.get(event.eventId);
    if (order && !saved?.refundedAt) received.add(order.id);
    if (order && expected === 'ACCEPTED') paid.add(order.id);
    if (!saved) problems.push(`Missing payment ${event.transactionHash} (${expected})`);
    else if (
      saved.outcome !== expected ||
      saved.orderId !== (order?.id ?? null) ||
      BigInt(saved.amountAtomic) !== event.amount ||
      saved.assetContractAddress !== event.contract
    ) {
      problems.push(`Payment ${event.transactionHash}: saved ${saved.outcome}, chain says ${expected}`);
    }
  }
  for (const p of payments.values()) {
    if (!seen.has(p.eventId) && p.ledgerSequence >= start && p.ledgerSequence <= latest - 2) {
      problems.push(`Payment ${p.transactionHash} is saved but not on chain`);
    }
  }

  for (const p of payments.values()) {
    if (!p.refundedAt || p.ledgerSequence < start) continue;
    const { status } = await stellar.server.getTransaction(p.refundTransactionHash!);
    if (status !== 'SUCCESS') problems.push(`Refund ${p.refundTransactionHash} is ${status} on Stellar`);
  }

  const names = new Map(merchants.map((m) => [m.id, m.businessName]));
  for (const order of orders) {
    const history = [...payments.values()].filter((p) => p.orderId === order.id);
    const expected = paid.has(order.id) ? ['PAID'] : received.has(order.id) ? ['EXCEPTION'] : ['PENDING', 'EXPIRED'];
    const ok = expected.includes(order.status);
    if (!ok) problems.push(`Order ${order.orderReference}: ${order.status}, chain says ${expected.join(' or ')}`);
    const results =
      history
        .map((p) => `${p.outcome}${p.refundedAt ? ' refunded' : ''} ${p.transactionHash.slice(0, 8)}`)
        .join(', ') || 'no payments';
    say(`${ok ? 'OK ' : 'BAD'} ${names.get(order.merchantId)} / ${order.orderReference}: ${order.status} (${results})`);
  }
  for (const [vault, merchant] of vaults) {
    const actual = await stellar.usdcBalance(vault);
    const expected = balances.get(vault) ?? 0n;
    if (actual !== expected) problems.push(`Vault ${vault} holds ${actual}, history says ${expected}`);
    say(`${actual === expected ? 'OK ' : 'BAD'} ${merchant.businessName} vault balance: ${actual} (atomic units)`);
  }

  say(
    `${orders.length} orders, ${payments.size} payments, ${withdrawals.size} withdrawals, ledgers ${start}-${latest - 2}`,
  );
  problems.forEach((p) => say(`PROBLEM ${p}`));
  say(problems.length ? `FAILED with ${problems.length} problem(s)` : 'PASSED');
  await db.destroy();
  if (problems.length) process.exitCode = 1;
}

void audit().catch((e) => {
  console.error('[audit] Could not finish:', e);
  process.exitCode = 1;
});
