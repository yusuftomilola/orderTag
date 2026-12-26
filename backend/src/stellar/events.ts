import { Address, rpc, scValToNative, xdr } from '@stellar/stellar-sdk';

interface EventBase {
  eventId: string;
  eventIndex: number;
  transactionHash: string;
  ledger: number;
  closedAt: Date;
  contract: string;
}

export interface TransferEvent extends EventBase {
  kind: 'transfer';
  from: string;
  to: string;
  amount: bigint;
  /** Order identifier, or null when the sender used the plain C... address. */
  muxedId: string | null;
}

export interface WithdrawEvent extends EventBase {
  kind: 'withdraw';
  to: string;
  amount: bigint;
}

export type VaultEvent = TransferEvent | WithdrawEvent;

const int128 = (value: xdr.ScVal | undefined): bigint | null =>
  value?.type === 'scvI128' ? (scValToNative(value) as bigint) : null;

/**
 * Decodes an RPC event. Any contract can emit something that looks like a
 * transfer, so unexpected shapes give null. Callers must still check `contract`.
 */
export function decodeEvent(event: rpc.Api.EventResponse): VaultEvent | null {
  if (!event.contractId || event.topic[0]?.type !== 'scvSymbol') return null;
  const base: EventBase = {
    eventId: event.id,
    eventIndex: Number(event.id.split('-')[1]),
    transactionHash: event.txHash,
    ledger: event.ledger,
    closedAt: new Date(event.ledgerClosedAt),
    contract: event.contractId.toString(),
  };
  const address = (i: number) =>
    event.topic[i]?.type === 'scvAddress' ? Address.fromScVal(event.topic[i]).toString() : null;
  const field = (name: string) =>
    event.value.type === 'scvMap'
      ? event.value.map?.find((e) => e.key.type === 'scvSymbol' && scValToNative(e.key) === name)?.val
      : undefined;

  switch (scValToNative(event.topic[0])) {
    case 'transfer': {
      const [from, to] = [address(1), address(2)];
      // The data is a plain i128, or a map when the destination was muxed.
      const amount = int128(event.value.type === 'scvMap' ? field('amount') : event.value);
      const id = field('to_muxed_id');
      if (!from || !to || amount === null || amount <= 0n) return null;
      const muxedId = id?.type === 'scvU64' ? String(scValToNative(id)) : null;
      return { ...base, kind: 'transfer', from, to, amount, muxedId };
    }
    case 'withdraw': {
      const to = address(1);
      const amount = int128(field('amount'));
      return to && amount !== null ? { ...base, kind: 'withdraw', to, amount } : null;
    }
    default:
      return null;
  }
}
