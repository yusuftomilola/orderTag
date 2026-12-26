import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { StrKey } from '@stellar/stellar-sdk';
import { DataSource, IsNull, Not } from 'typeorm';
import { config } from '../common/config';
import { Merchant, Order, Payment } from '../database/entities';
import { StellarService, SubmitResult } from '../stellar/stellar.service';

// Prepared transactions expire after five minutes, so one that is still unknown
// after this long can no longer reach the ledger.
const ABANDONED_AFTER_MS = 7 * 60_000;

/**
 * Returns payments that were not accepted to whoever sent them. The amount,
 * token and destination always come from the recorded payment. The merchant's
 * wallet signs, and a refund counts as done only once Stellar confirms it.
 */
@Injectable()
export class RefundService {
  private readonly logger = new Logger(RefundService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly stellar: StellarService,
  ) {}

  async prepare(merchant: Merchant, payment: Payment): Promise<string> {
    this.assertRefundable(payment);
    if (payment.refundTransactionHash) throw new ConflictException('A refund for this payment is already in progress');

    const vault = payment.destinationContractAddress;
    const isUsdc = payment.assetContractAddress === config.assetContract;
    if (!isUsdc && !(await this.stellar.canRecover(vault))) {
      throw new BadRequestException('This vault was deployed from an earlier version that can only release USDC');
    }
    const held = isUsdc
      ? await this.stellar.usdcBalance(vault)
      : await this.stellar.tokenBalance(payment.assetContractAddress, vault);
    if ((held ?? 0n) < BigInt(payment.amountAtomic)) {
      throw new BadRequestException(
        'The vault no longer holds enough of this token. Refund the sender from your wallet.',
      );
    }
    const sender = payment.senderAddress;
    if (isUsdc && StrKey.isValidEd25519PublicKey(sender) && (await this.stellar.usdcBalance(sender)) === null) {
      throw new BadRequestException(
        'The sender can no longer receive USDC, because their account has no USDC trustline',
      );
    }
    return this.stellar.prepare(merchant.walletAddress!, this.operation(payment));
  }

  async submit(payment: Payment, signedXdr: string): Promise<SubmitResult> {
    this.assertRefundable(payment);
    let claimed = '';
    try {
      const result = await this.stellar.submit(
        signedXdr,
        () => this.operation(payment),
        async (hash) => {
          await this.claim(payment.id, hash);
          claimed = hash;
        },
      );
      if (result.status === 'SUCCESS') await this.complete(payment.id, result.hash);
      return result;
    } catch (e) {
      // Refused by the network, so it can never go through and another try is safe.
      // Any other error leaves the claim for `settlePending` to look into.
      if (claimed && e instanceof BadRequestException) await this.release(payment.id, claimed);
      throw e;
    }
  }

  /** Follows up refunds whose result was not known when they were submitted. */
  async settlePending(): Promise<void> {
    const pending = await this.db
      .getRepository(Payment)
      .findBy({ refundTransactionHash: Not(IsNull()), refundedAt: IsNull() });
    for (const { id, refundTransactionHash: hash, refundStartedAt } of pending) {
      const { status } = await this.stellar.server.getTransaction(hash!);
      if (status === 'SUCCESS') await this.complete(id, hash!);
      else if (status === 'FAILED' || Date.now() - refundStartedAt!.getTime() > ABANDONED_AFTER_MS) {
        this.logger.warn(`Refund ${hash} did not go through`);
        await this.release(id, hash!);
      }
    }
  }

  private operation(payment: Payment) {
    const { destinationContractAddress: vault, assetContractAddress: token, senderAddress: sender } = payment;
    const amount = BigInt(payment.amountAtomic);
    return token === config.assetContract
      ? this.stellar.withdraw(vault, sender, amount)
      : this.stellar.recover(vault, token, sender, amount);
  }

  private assertRefundable(payment: Payment) {
    if (payment.outcome === 'ACCEPTED') throw new BadRequestException('This payment was accepted for its order');
    if (payment.refundedAt) throw new ConflictException('This payment was already refunded');
  }

  /** Reserves the payment for one transaction before it is sent, so it cannot be refunded twice. */
  private async claim(id: string, hash: string): Promise<void> {
    const [rows]: [unknown[], number] = await this.db.query(
      `UPDATE payments SET refund_transaction_hash = $2, refund_started_at = now()
       WHERE id = $1 AND refunded_at IS NULL
         AND (refund_transaction_hash IS NULL OR refund_transaction_hash = $2)
       RETURNING id`,
      [id, hash],
    );
    if (rows.length === 0) throw new ConflictException('A refund for this payment is already in progress');
  }

  private async release(id: string, hash: string): Promise<void> {
    await this.db
      .getRepository(Payment)
      .update(
        { id, refundTransactionHash: hash, refundedAt: IsNull() },
        { refundTransactionHash: null, refundStartedAt: null },
      );
  }

  private async complete(id: string, hash: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { orderId } = await tx.getRepository(Payment).findOneByOrFail({ id });
      // Same lock as recording a payment, so the two cannot interleave.
      const order =
        orderId &&
        (await tx.getRepository(Order).findOne({ where: { id: orderId }, lock: { mode: 'pessimistic_write' } }));
      const { affected } = await tx
        .getRepository(Payment)
        .update(
          { id, refundTransactionHash: hash, refundedAt: IsNull() },
          { refundedAt: new Date(), resolvedAt: () => 'coalesce(resolved_at, now())' },
        );
      if (!affected) return;
      this.logger.log(`Refunded payment ${id}: ${hash}`);

      // With every wrong payment returned, the order is simply waiting to be paid again.
      if (order && order.status === 'EXCEPTION') {
        const kept = await tx.getRepository(Payment).countBy({ orderId: order.id, refundedAt: IsNull() });
        if (kept === 0) await tx.update(Order, order.id, { status: 'PENDING' });
      }
    });
  }
}
