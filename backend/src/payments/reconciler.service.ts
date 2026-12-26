import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { rpc } from '@stellar/stellar-sdk';
import { DataSource, IsNull, Not } from 'typeorm';
import { config } from '../common/config';
import { Merchant, Order, Payment, SyncState, Withdrawal } from '../database/entities';
import { TransferEvent, WithdrawEvent, decodeEvent } from '../stellar/events';
import { StellarService } from '../stellar/stellar.service';
import { classify } from './classify';
import { RefundService } from './refund.service';
import { vaultEvents } from './vault-events';

const LEDGERS_PER_SCAN = 2000;

/**
 * Turns on-chain events into payments. This is the only code that can mark an
 * order as paid. Every write is keyed by the network's event ID, so scanning the
 * same ledgers again is harmless.
 */
@Injectable()
export class ReconcilerService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ReconcilerService.name);
  private timer?: NodeJS.Timeout;
  private stopped = false;
  lastSuccessAt: Date | null = null;

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly stellar: StellarService,
    private readonly refunds: RefundService,
  ) {}

  onApplicationBootstrap() {
    void this.loop();
  }

  onApplicationShutdown() {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  private async loop(): Promise<void> {
    let behind = false;
    try {
      behind = await this.scan();
      this.lastSuccessAt = new Date();
    } catch (e) {
      // The saved position has not moved, so the next run retries these ledgers.
      this.logger.error(`Scan failed, will retry: ${String(e)}`);
    }
    if (!this.stopped) this.timer = setTimeout(() => void this.loop(), behind ? 0 : config.scanIntervalMs);
  }

  /** Reads the next window of ledgers. Returns true if more are waiting. */
  async scan(): Promise<boolean> {
    const { sequence: latest, closeTime } = await this.stellar.server.getLatestLedger();
    const { oldestLedger } = await this.stellar.server.getHealth();
    const states = this.db.getRepository(SyncState);
    let state = await states.findOneBy({ id: 1 });
    if (!state) {
      state = await states.save({ id: 1, lastLedger: latest - 1, gapFrom: null, gapTo: null });
    }

    let start = state.lastLedger + 1;
    if (start > latest) return false;
    if (start < oldestLedger) {
      // RPC keeps a limited history. Record what could not be read rather than hide it.
      this.logger.error(`Ledgers ${start}-${oldestLedger - 1} are no longer available from RPC`);
      state.gapFrom ??= start;
      state.gapTo = oldestLedger - 1;
      start = oldestLedger;
    }
    const end = Math.min(start + LEDGERS_PER_SCAN - 1, latest);
    await this.processLedgers(start, end);

    state.lastLedger = end;
    await states.save(state);
    if (end < latest) return true;
    await this.refunds.settlePending();
    await this.expireOrders(new Date(Number(closeTime) * 1000));
    return false;
  }

  /** Checks one ledger right away. On failure the regular scan still covers it. */
  async tryProcessLedger(ledger: number): Promise<void> {
    await this.processLedgers(ledger, ledger).catch((e) =>
      this.logger.warn(`Early check of ledger ${ledger}: ${String(e)}`),
    );
  }

  /** Processes the inclusive ledger range for every vault. */
  async processLedgers(start: number, end: number): Promise<void> {
    const merchants = await this.db.getRepository(Merchant).findBy({ vaultContractAddress: Not(IsNull()) });
    const vaults = new Map(merchants.map((m) => [m.vaultContractAddress!, m]));
    for await (const event of vaultEvents(this.stellar.server, [...vaults.keys()], start, end)) {
      await this.handle(event, vaults);
    }
  }

  private async handle(raw: rpc.Api.EventResponse, vaults: Map<string, Merchant>): Promise<void> {
    const event = decodeEvent(raw);
    if (!event) return;
    const merchant = vaults.get(event.kind === 'transfer' ? event.to : event.contract);
    if (!merchant) return;

    const repository = this.db.getRepository<Payment | Withdrawal>(event.kind === 'transfer' ? Payment : Withdrawal);
    if (await repository.existsBy({ eventId: event.eventId })) return;
    if (!(await this.stellar.transactionContainsEvent(raw))) {
      this.logger.error(`Event ${event.eventId} is not confirmed by transaction ${event.transactionHash}; ignored`);
      return;
    }
    if (event.kind === 'transfer') await this.recordTransfer(event, merchant);
    else await this.recordWithdrawal(event, merchant);
  }

  async recordTransfer(event: TransferEvent, merchant: Merchant): Promise<void> {
    await this.db.transaction(async (tx) => {
      // Locking the order serializes concurrent payments to it.
      const order = event.muxedId
        ? await tx.getRepository(Order).findOne({
            where: { muxedId: event.muxedId, merchantId: merchant.id },
            lock: { mode: 'pessimistic_write' },
          })
        : null;

      // Anyone can create a token and send it here. Without a matching order it is noise.
      if (!order && event.contract !== merchant.assetContractAddress) return;

      const outcome = classify(event, order);
      const inserted: unknown[] = await tx.query(
        `INSERT INTO payments (merchant_id, order_id, outcome, event_id, transaction_hash, event_index, sender_address,
           destination_contract_address, muxed_id, asset_contract_address, amount_atomic, ledger_sequence,
           ledger_closed_at, verified_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,now())
         ON CONFLICT DO NOTHING RETURNING id`,
        [
          merchant.id,
          order?.id ?? null,
          outcome,
          event.eventId,
          event.transactionHash,
          event.eventIndex,
          event.from,
          event.to,
          event.muxedId,
          event.contract,
          event.amount.toString(),
          event.ledger,
          event.closedAt,
        ],
      );
      if (inserted.length === 0) return;

      if (order && outcome === 'ACCEPTED') {
        await tx.update(Order, order.id, { status: 'PAID', paidAt: event.closedAt });
      } else if (order && order.status !== 'PAID') {
        await tx.update(Order, order.id, { status: 'EXCEPTION' });
      }
      this.logger.log(`${outcome}: ${event.transactionHash} for order ${order?.orderReference ?? '(none)'}`);
    });
  }

  private async recordWithdrawal(event: WithdrawEvent, merchant: Merchant): Promise<void> {
    await this.db
      .createQueryBuilder()
      .insert()
      .into(Withdrawal)
      .values({
        merchantId: merchant.id,
        eventId: event.eventId,
        transactionHash: event.transactionHash,
        destinationAddress: event.to,
        amountAtomic: event.amount.toString(),
        ledgerSequence: event.ledger,
        ledgerClosedAt: event.closedAt,
      })
      .orIgnore()
      .execute();
  }

  /** Runs only once scanning has caught up, so a payment made in time is never missed. */
  private async expireOrders(ledgerTime: Date): Promise<void> {
    await this.db.query(
      `UPDATE orders SET status = 'EXPIRED', updated_at = now() WHERE status = 'PENDING' AND expires_at < $1`,
      [ledgerTime],
    );
  }
}
