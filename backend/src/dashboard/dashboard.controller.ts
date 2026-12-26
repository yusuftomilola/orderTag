import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, Repository } from 'typeorm';
import { z } from 'zod';
import { AuthGuard, CurrentMerchant } from '../auth/auth.guard';
import { fromAtomic } from '../common/amount';
import { config } from '../common/config';
import { paymentView } from '../common/views';
import { ZodPipe } from '../common/zod.pipe';
import { Merchant, Payment, SyncState } from '../database/entities';
import { ReconcilerService } from '../payments/reconciler.service';

const listSchema = z.object({
  filter: z.enum(['all', 'accepted', 'exceptions']).default('all'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
const PAGE_SIZE = 20;

@Controller()
@UseGuards(AuthGuard)
export class DashboardController {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly reconciler: ReconcilerService,
  ) {}

  @Get('dashboard')
  async dashboard(@CurrentMerchant() { id }: Merchant) {
    const [[counts], [totals], activity, recent, sync] = await Promise.all([
      this.db.query(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE status = 'PAID')::int AS paid,
                count(*) FILTER (WHERE status = 'PENDING')::int AS pending
         FROM orders WHERE merchant_id = $1`,
        [id],
      ),
      this.db.query(
        `SELECT coalesce(sum(amount_atomic) FILTER (WHERE outcome = 'ACCEPTED'), 0)::text AS collected,
                count(*) FILTER (WHERE outcome <> 'ACCEPTED' AND resolved_at IS NULL)::int AS exceptions
         FROM payments WHERE merchant_id = $1`,
        [id],
      ),
      this.db.query(
        `SELECT to_char(day, 'YYYY-MM-DD') AS date, coalesce(sum(p.amount_atomic), 0)::text AS amount, count(p.id)::int AS count
         FROM generate_series((now() AT TIME ZONE 'utc')::date - 13, (now() AT TIME ZONE 'utc')::date, '1 day') AS day
         LEFT JOIN payments p ON p.merchant_id = $1 AND p.outcome = 'ACCEPTED'
           AND (p.ledger_closed_at AT TIME ZONE 'utc')::date = day::date
         GROUP BY day ORDER BY day`,
        [id],
      ),
      this.payments.find({
        where: { merchantId: id },
        relations: { order: true },
        order: { ledgerClosedAt: 'DESC' },
        take: 6,
      }),
      this.db.getRepository(SyncState).findOneBy({ id: 1 }),
    ]);
    return {
      totalOrders: counts.total,
      paidOrders: counts.paid,
      pendingOrders: counts.pending,
      openExceptions: totals.exceptions,
      collected: fromAtomic(totals.collected, config.assetDecimals),
      assetCode: config.assetCode,
      activity: activity.map((a: { date: string; amount: string; count: number }) => ({
        ...a,
        amount: fromAtomic(a.amount, config.assetDecimals),
      })),
      recentPayments: recent.map(paymentView),
      sync: {
        lastLedger: sync?.lastLedger ?? null,
        lastSuccessAt: this.reconciler.lastSuccessAt,
        gap: sync?.gapFrom ? { from: sync.gapFrom, to: sync.gapTo } : null,
      },
    };
  }

  @Get('payments')
  async list(
    @CurrentMerchant() merchant: Merchant,
    @Query(new ZodPipe(listSchema as z.ZodType<z.output<typeof listSchema>>)) query: z.output<typeof listSchema>,
  ) {
    const [items, total] = await this.payments.findAndCount({
      where: {
        merchantId: merchant.id,
        ...(query.filter === 'accepted' && { outcome: 'ACCEPTED' as const }),
        ...(query.filter === 'exceptions' && { outcome: Not('ACCEPTED' as const) }),
      },
      relations: { order: true },
      order: { ledgerClosedAt: 'DESC' },
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    });
    return { items: items.map(paymentView), total, page: query.page, pageSize: PAGE_SIZE };
  }

  /** Marks an exception as dealt with. It never changes the order's status. */
  @Post('payments/:id/resolve')
  @HttpCode(200)
  async resolve(@CurrentMerchant() merchant: Merchant, @Param('id', ParseUUIDPipe) id: string) {
    const payment = await this.payments.findOne({ where: { id, merchantId: merchant.id }, relations: { order: true } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.outcome === 'ACCEPTED') throw new BadRequestException('This payment has no exception to resolve');
    payment.resolvedAt ??= new Date();
    await this.payments.update(id, { resolvedAt: payment.resolvedAt });
    return paymentView(payment);
  }
}
