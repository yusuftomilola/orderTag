import { Address, rpc, xdr } from '@stellar/stellar-sdk';

const PAGE_SIZE = 100;
const VAULTS_PER_REQUEST = 5;
// RPC limits how many ledgers one request may cover.
const LEDGERS_PER_REQUEST = 5000;
const symbol = (name: string) => xdr.ScVal.scvSymbol(name).toXdr('base64');

/** Yields every transfer to, and withdrawal from, the given vaults in an inclusive ledger range. */
export async function* vaultEvents(
  server: rpc.Server,
  vaults: string[],
  start: number,
  end: number,
): AsyncGenerator<rpc.Api.EventResponse> {
  for (let i = 0; i < vaults.length; i += VAULTS_PER_REQUEST) {
    const group = vaults.slice(i, i + VAULTS_PER_REQUEST);
    const filters: rpc.Api.EventFilter[] = [
      // Deliberately not limited to USDC, so payments in the wrong asset are noticed.
      {
        type: 'contract',
        topics: group.map((v) => [symbol('transfer'), '*', new Address(v).toScVal().toXdr('base64'), '**']),
      },
      { type: 'contract', contractIds: group, topics: [[symbol('withdraw'), '*']] },
    ];
    for (let from = start; from <= end; from += LEDGERS_PER_REQUEST) {
      const to = Math.min(from + LEDGERS_PER_REQUEST - 1, end);
      let page = await server.getEvents({ startLedger: from, endLedger: to + 1, filters, limit: PAGE_SIZE });
      for (;;) {
        // RPC is load balanced. A node that is behind would silently omit the newest events.
        if (page.latestLedger < to) throw new Error(`RPC node is at ledger ${page.latestLedger}, need ${to}`);
        // Following a cursor can run past the range.
        for (const event of page.events) if (event.ledger <= to) yield event;
        if (page.events.length < PAGE_SIZE || page.events[page.events.length - 1].ledger > to) break;
        page = await server.getEvents({ cursor: page.cursor, filters, limit: PAGE_SIZE });
      }
    }
  }
}
