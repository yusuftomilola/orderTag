import { Body, Controller, HttpCode, NotFoundException, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { z } from 'zod';
import { AuthGuard, CurrentMerchant } from '../auth/auth.guard';
import { signedSchema } from '../common/schemas';
import { ZodPipe } from '../common/zod.pipe';
import { Merchant, Payment } from '../database/entities';
import { ReconcilerService } from './reconciler.service';
import { RefundService } from './refund.service';

@Controller('payments/:id/refund')
@UseGuards(AuthGuard)
export class RefundController {
  constructor(
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly refunds: RefundService,
    private readonly reconciler: ReconcilerService,
  ) {}

  @Post('prepare')
  @HttpCode(200)
  async prepare(@CurrentMerchant() merchant: Merchant, @Param('id', ParseUUIDPipe) id: string) {
    return { xdr: await this.refunds.prepare(merchant, await this.find(merchant, id)) };
  }

  @Post('submit')
  @HttpCode(200)
  async submit(
    @CurrentMerchant() merchant: Merchant,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(signedSchema)) { signedXdr }: z.infer<typeof signedSchema>,
  ) {
    const { hash, status, ledger } = await this.refunds.submit(await this.find(merchant, id), signedXdr);
    if (ledger) await this.reconciler.tryProcessLedger(ledger);
    return { hash, status };
  }

  private async find(merchant: Merchant, id: string): Promise<Payment> {
    const payment = await this.payments.findOneBy({ id, merchantId: merchant.id });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }
}
