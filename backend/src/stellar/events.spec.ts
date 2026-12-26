import { Address, Contract, Keypair, StrKey, nativeToScVal, rpc, xdr } from '@stellar/stellar-sdk';
import { decodeEvent } from './events';
import { decodePaymentAddress, paymentAddress, randomMuxedId } from './muxed';

const contract = (fill: number) => StrKey.encodeContract(new Uint8Array(32).fill(fill));
const token = contract(1);
const vault = contract(2);
const payer = Keypair.random().publicKey();
const sym = (s: string) => xdr.ScVal.scvSymbol(s);
const i128 = (n: bigint) => nativeToScVal(n, { type: 'i128' });
const entry = (key: string, val: xdr.ScVal) => new xdr.ScMapEntry({ key: sym(key), val });

function event(value: xdr.ScVal, name = 'transfer'): rpc.Api.EventResponse {
  return {
    id: '0027698407300739072-0000000003',
    type: 'contract',
    ledger: 100,
    ledgerClosedAt: '2026-12-26T00:00:00Z',
    transactionIndex: 1,
    operationIndex: 0,
    txHash: 'ab'.repeat(32),
    contractId: new Contract(token),
    topic: [sym(name), new Address(payer).toScVal(), new Address(vault).toScVal()],
    value,
  };
}

describe('payment addresses', () => {
  it('round-trips the largest 64-bit identifier exactly', () => {
    const address = paymentAddress(vault, '18446744073709551615');
    expect(address).toMatch(/^W/);
    expect(decodePaymentAddress(address)).toEqual({ contract: vault, muxedId: '18446744073709551615' });
  });

  it('rejects identifiers beyond 64 bits', () => {
    expect(() => paymentAddress(vault, '18446744073709551616')).toThrow();
  });

  it('generates identifiers in range', () => {
    const id = BigInt(randomMuxedId());
    expect(id > 0n && id < 2n ** 64n).toBe(true);
  });
});

describe('decodeEvent', () => {
  it('reads the amount and identifier of a muxed transfer', () => {
    const id = xdr.ScVal.scvU64(14022958892012134275n);
    const value = xdr.ScVal.scvMap([entry('amount', i128(125n)), entry('to_muxed_id', id)]);
    expect(decodeEvent(event(value))).toMatchObject({
      kind: 'transfer',
      contract: token,
      from: payer,
      to: vault,
      amount: 125n,
      muxedId: '14022958892012134275',
      eventIndex: 3,
    });
  });

  it('reads a transfer to the plain contract address as having no identifier', () => {
    expect(decodeEvent(event(i128(5n)))).toMatchObject({ amount: 5n, muxedId: null });
  });

  it('ignores an identifier that is not a u64', () => {
    const value = xdr.ScVal.scvMap([entry('amount', i128(5n)), entry('to_muxed_id', xdr.ScVal.scvString('7'))]);
    expect(decodeEvent(event(value))).toMatchObject({ muxedId: null });
  });

  it('ignores malformed and non-positive transfers', () => {
    expect(decodeEvent(event(sym('nonsense')))).toBeNull();
    expect(decodeEvent(event(i128(0n)))).toBeNull();
    expect(decodeEvent(event(i128(5n), 'approve'))).toBeNull();
  });
});
