import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Throttle } from '@nestjs/throttler';
import { StrKey } from '@stellar/stellar-sdk';
import { Repository } from 'typeorm';
import { z } from 'zod';
import { fromAtomic } from '../common/amount';
import { receivedView } from '../common/views';
import { ZodPipe } from '../common/zod.pipe';
import { signedSchema } from '../common/schemas';
import { Order, Payment } from '../database/entities';
import { ReconcilerService } from '../payments/reconciler.service';
import { StellarService } from '../stellar/stellar.service';

const prepareSchema = z.object({
  payer: z.string().refine((v) => StrKey.isValidEd25519PublicKey(v), 'Connect a valid Stellar account'),
});

/** Public endpoints. The order UUID in the link is the only credential. */
@Controller('checkout/:id')
export class CheckoutController {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly stellar: StellarService,
    private readonly reconciler: ReconcilerService,
  ) {}

  @Get()
  async view(@Param('id', ParseUUIDPipe) id: string) {
    const order = await this.find(id);
    // The accepted payment if there is one, otherwise the most recent problem.
    const payment = await this.payments
      .createQueryBuilder('p')
      .where('p.orderId = :id', { id })
      .orderBy(`CASE WHEN p.outcome = 'ACCEPTED' THEN 0 ELSE 1 END`)
      .addOrderBy('p.ledgerClosedAt', 'DESC')
      .getOne();
    return {
      id: order.id,
      merchantName: order.merchant!.businessName,
      network: order.merchant!.network,
      orderReference: order.orderReference,
      description: order.description,
      amount: fromAtomic(order.amountAtomic, order.assetDecimals),
      assetCode: order.assetCode,
      paymentAddress: order.paymentAddress,
      muxedId: order.muxedId,
      status: order.status,
      expiresAt: order.expiresAt,
      paidAt: order.paidAt,
      payment: payment && {
        outcome: payment.outcome,
        transactionHash: payment.transactionHash,
        senderAddress: payment.senderAddress,
        ledgerSequence: payment.ledgerSequence,
        ...receivedView(payment),
        refundTransactionHash: payment.refundedAt && payment.refundTransactionHash,
      },
    };
  }

  @Post('prepare')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async prepare(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(prepareSchema)) { payer }: z.infer<typeof prepareSchema>,
  ) {
    const order = await this.find(id);
    this.assertPayable(order);
    const balance = await this.stellar.usdcBalance(payer);
    if (balance === null) {
      throw new BadRequestException('This wallet cannot hold Testnet USDC yet. Add a USDC trustline, then fund it.');
    }
    if (balance < BigInt(order.amountAtomic)) {
      throw new BadRequestException(
        `This wallet holds ${fromAtomic(balance, order.assetDecimals)} USDC, which is less than the amount due.`,
      );
    }
    const operation = this.stellar.transfer(payer, order.paymentAddress, order.amountAtomic);
    return { xdr: await this.stellar.prepare(payer, operation, order.expiresAt) };
  }

  /** Relays the signed payment. The order changes only if the reconciler then finds the event. */
  @Post('submit')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async submit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(signedSchema)) { signedXdr }: z.infer<typeof signedSchema>,
  ) {
    const order = await this.find(id);
    const result = await this.stellar.submit(signedXdr, (source) =>
      this.stellar.transfer(source, order.paymentAddress, order.amountAtomic),
    );
    if (result.ledger) await this.reconciler.tryProcessLedger(result.ledger);
    return { hash: result.hash, status: result.status };
  }

  private async find(id: string): Promise<Order> {
    const order = await this.orders.findOne({ where: { id }, relations: { merchant: true } });
    if (!order) throw new NotFoundException('This payment link does not exist');
    return order;
  }

  private assertPayable(order: Order) {
    if (order.status === 'PAID') throw new BadRequestException('This order is already paid');
    if (order.status === 'EXPIRED' || (order.expiresAt && order.expiresAt <= new Date())) {
      throw new BadRequestException('This payment link has expired');
    }
  }
}
