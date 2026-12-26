import { fromAtomic, toAtomic } from '../common/amount';
import type { Order } from '../database/entities';
import { classify } from './classify';

const order: Order = Object.assign(Object.create(null), {
  assetContractAddress: 'USDC',
  amountAtomic: '250000000',
  status: 'PENDING',
  expiresAt: new Date('2026-01-02T00:00:00Z'),
});
const payment = { contract: 'USDC', amount: 250000000n, closedAt: new Date('2026-01-01T00:00:00Z') };

describe('classify', () => {
  it.each([
    ['ACCEPTED', payment, order],
    ['WRONG_AMOUNT', { ...payment, amount: 249999999n }, order],
    ['WRONG_AMOUNT', { ...payment, amount: 250000001n }, order],
    ['WRONG_ASSET', { ...payment, contract: 'FAKE' }, order],
    ['LATE', { ...payment, closedAt: new Date('2026-01-03T00:00:00Z') }, order],
    ['DUPLICATE', payment, { ...order, status: 'PAID' as const }],
    ['ACCEPTED', payment, { ...order, status: 'EXCEPTION' as const }],
    ['UNMATCHED', payment, null],
  ])('gives %s', (expected, event, target) => {
    expect(classify(event, target)).toBe(expected);
  });
});

describe('amounts', () => {
  it('converts without losing precision', () => {
    expect(toAtomic('0.0000001', 7)).toBe(1n);
    expect(toAtomic('123456789012345.1234567', 7)).toBe(1234567890123451234567n);
    expect(fromAtomic('250000000', 7)).toBe('25.00');
    expect(fromAtomic(1n, 7)).toBe('0.0000001');
  });

  it.each(['', '-1', '1e5', '1.', '.5', '0.00000001', 'abc'])('rejects %p', (value) => {
    expect(() => toAtomic(value, 7)).toThrow();
  });
});
