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

/** Names the asset and amount received. Only assets whose identity is certain get a code. */
export const receivedView = (p: Payment) => {
  const code =
    p.assetContractAddress === config.assetContract
      ? config.assetCode
      : p.assetContractAddress === config.xlmContract
        ? 'XLM'
        : null;
  return {
    assetCode: code,
    // USDC and XLM both use 7 decimals. Other tokens may not, so give their raw units.
    amount: code ? fromAtomic(p.amountAtomic, config.assetDecimals) : p.amountAtomic,
  };
};

export const paymentView = (p: Payment) => {
  return {
    id: p.id,
    outcome: p.outcome,
    orderId: p.orderId,
    orderReference: p.order?.orderReference ?? null,
    expected: p.order
      ? { amount: fromAtomic(p.order.amountAtomic, p.order.assetDecimals), assetCode: p.order.assetCode }
      : null,
    transactionHash: p.transactionHash,
    eventIndex: p.eventIndex,
    senderAddress: p.senderAddress,
    destinationContractAddress: p.destinationContractAddress,
    muxedId: p.muxedId,
    assetContractAddress: p.assetContractAddress,
    ...receivedView(p),
    ledgerSequence: p.ledgerSequence,
    ledgerClosedAt: p.ledgerClosedAt,
    verifiedAt: p.verifiedAt,
    resolvedAt: p.resolvedAt,
    refundTransactionHash: p.refundTransactionHash,
    refundedAt: p.refundedAt,
  };
};
