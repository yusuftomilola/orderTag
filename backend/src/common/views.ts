import type { Order, Payment } from '../database/entities';
import { fromAtomic } from './amount';
import { config } from './config';

export const orderView = (o: Order) => ({
  id: o.id,
  orderReference: o.orderReference,
  customerName: o.customerName,
  customerEmail: o.customerEmail,
  description: o.description,
  amount: fromAtomic(o.amountAtomic, o.assetDecimals),
  assetCode: o.assetCode,
  muxedId: o.muxedId,
  paymentAddress: o.paymentAddress,
  status: o.status,
  expiresAt: o.expiresAt,
  paidAt: o.paidAt,
  createdAt: o.createdAt,
  checkoutUrl: `${config.webUrl}/pay/${o.id}`,
});

export const paymentView = (p: Payment) => {
  const known = p.assetContractAddress === config.assetContract;
  return {
    id: p.id,
    outcome: p.outcome,
    orderId: p.orderId,
    orderReference: p.order?.orderReference ?? null,
    transactionHash: p.transactionHash,
    eventIndex: p.eventIndex,
    senderAddress: p.senderAddress,
    destinationContractAddress: p.destinationContractAddress,
    muxedId: p.muxedId,
    assetContractAddress: p.assetContractAddress,
    assetCode: known ? config.assetCode : null,
    // Other tokens may use a different precision, so give their raw units.
    amount: known ? fromAtomic(p.amountAtomic, config.assetDecimals) : p.amountAtomic,
    ledgerSequence: p.ledgerSequence,
    ledgerClosedAt: p.ledgerClosedAt,
    verifiedAt: p.verifiedAt,
    resolvedAt: p.resolvedAt,
  };
};
