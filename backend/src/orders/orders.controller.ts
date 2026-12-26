import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { z } from 'zod';
import { AuthGuard, CurrentMerchant } from '../auth/auth.guard';
import { toAtomic } from '../common/amount';
import { config } from '../common/config';
import { isUniqueViolation } from '../common/db-errors';
import { ZodPipe } from '../common/zod.pipe';
import { Merchant, Order, Payment } from '../database/entities';
import { orderView, paymentView } from '../common/views';
import { paymentAddress, randomMuxedId } from '../stellar/muxed';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || null);

const createSchema = z.object({
  orderReference: z.string().trim().min(1, 'Enter an order reference').max(64),
  description: z.string().trim().min(1, 'Enter a description').max(500),
  customerName: optionalText(120),
  customerEmail: z.union([z.literal('').transform(() => null), z.string().trim().email().max(254)]).nullish(),
  amount: z.string().transform((value, ctx) => {
    try {
      const atomic = toAtomic(value, config.assetDecimals);
      if (atomic > 0n) return atomic;
      ctx.addIssue({ code: 'custom', message: 'Amount must be greater than zero' });
    } catch (e) {
      ctx.addIssue({ code: 'custom', message: (e as Error).message });
    }
    return z.NEVER;
  }),
  expiresInHours: z
    .number()
    .int()
    .min(1)
    .max(24 * 30)
    .nullish(),
});

const listSchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['PENDING', 'PAID', 'EXCEPTION', 'EXPIRED']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
const PAGE_SIZE = 20;

@Controller('orders')
@UseGuards(AuthGuard)
export class OrdersController {
  constructor(
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
  ) {}

  @Post()
  async create(
    @CurrentMerchant() merchant: Merchant,
    @Body(new ZodPipe(createSchema as z.ZodType<z.output<typeof createSchema>>)) body: z.output<typeof createSchema>,
  ) {
    if (!merchant.vaultContractAddress) {
      throw new BadRequestException('Set up your vault before creating orders');
    }
    for (;;) {
      const muxedId = randomMuxedId();
      const order = this.orders.create({
        merchantId: merchant.id,
        orderReference: body.orderReference,
        description: body.description,
        customerName: body.customerName,
        customerEmail: body.customerEmail ?? null,
        amountAtomic: body.amount.toString(),
        assetCode: config.assetCode,
        assetDecimals: config.assetDecimals,
        assetContractAddress: merchant.assetContractAddress,
        muxedId,
        paymentAddress: paymentAddress(merchant.vaultContractAddress, muxedId),
        status: 'PENDING',
        expiresAt: body.expiresInHours ? new Date(Date.now() + body.expiresInHours * 3_600_000) : null,
        paidAt: null,
      });
      try {
        return orderView(await this.orders.save(order));
      } catch (e) {
        if (isUniqueViolation(e, 'uq_orders_reference')) {
          throw new ConflictException('You already have an order with this reference');
        }
        // Another order already holds this random identifier, so draw a new one.
        if (!isUniqueViolation(e, 'uq_orders_muxed_id')) throw e;
      }
    }
  }

  @Get()
  async list(
    @CurrentMerchant() merchant: Merchant,
    @Query(new ZodPipe(listSchema as z.ZodType<z.output<typeof listSchema>>)) query: z.output<typeof listSchema>,
  ) {
    const qb = this.orders.createQueryBuilder('o').where('o.merchantId = :id', { id: merchant.id });
    if (query.status) qb.andWhere('o.status = :status', { status: query.status });
    if (query.search) {
      const term = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
      qb.andWhere(
        `(o.orderReference ILIKE :term OR o.description ILIKE :term OR o.customerName ILIKE :term
          OR o.customerEmail ILIKE :term OR o.muxedId::text = :exact OR o.paymentAddress = :exact)`,
        { term, exact: query.search },
      );
    }
    const [items, total] = await qb
      .orderBy('o.createdAt', 'DESC')
      .skip((query.page - 1) * PAGE_SIZE)
      .take(PAGE_SIZE)
      .getManyAndCount();
    return { items: items.map(orderView), total, page: query.page, pageSize: PAGE_SIZE };
  }

  @Get(':id')
  async get(@CurrentMerchant() merchant: Merchant, @Param('id', ParseUUIDPipe) id: string) {
    const order = await this.orders.findOneBy({ id, merchantId: merchant.id });
    if (!order) throw new NotFoundException('Order not found');
    const payments = await this.payments.find({ where: { orderId: id }, order: { ledgerClosedAt: 'DESC' } });
    return { ...orderView(order), payments: payments.map((p) => paymentView({ ...p, order })) };
  }
}
