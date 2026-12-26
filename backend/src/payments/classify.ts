import type { Order, PaymentOutcome } from '../database/entities';
import type { TransferEvent } from '../stellar/events';

/** Decides what a verified transfer means for the order it was addressed to. */
export function classify(
  event: Pick<TransferEvent, 'contract' | 'amount' | 'closedAt'>,
  order: Pick<Order, 'assetContractAddress' | 'amountAtomic' | 'status' | 'expiresAt'> | null,
): PaymentOutcome {
  if (!order) return 'UNMATCHED';
  if (event.contract !== order.assetContractAddress) return 'WRONG_ASSET';
  if (order.status === 'PAID') return 'DUPLICATE';
  if (event.amount !== BigInt(order.amountAtomic)) return 'WRONG_AMOUNT';
  if (order.expiresAt && event.closedAt > order.expiresAt) return 'LATE';
  return 'ACCEPTED';
}
