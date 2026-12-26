# OrderTag implementation plan

Progress is tracked in [STATUS.md](STATUS.md).

## Architecture

```
Browser (Next.js) --/api proxy--> NestJS API --> PostgreSQL
   |                                  |
   | signs XDR                        | builds, submits, verifies
Varial                            Soroban RPC (Testnet)
                                      |
                        USDC SAC <--> Merchant vault contract
```

| Component | Responsibility |
| --- | --- |
| `contracts/vault` | Holds a merchant's USDC. Owner-only `withdraw`. |
| `backend` | Accounts, orders, W-address derivation, unsigned transaction building, event scanning, verification |
| `frontend` | Dashboard and checkout. Talks to the Varial wallet for signatures. Contains no verification logic. |

The server never holds a signing key. It builds unsigned transactions; the user's wallet signs them.

## Smart contract functions

`__constructor(owner, asset)`, `withdraw(to: MuxedAddress, amount)`, `balance()`, `owner()`, `asset()`

Orders share the vault's single balance. The muxed identifier is for reconciliation only.

## Stellar integration

1. `encodeMuxedContractAddress(C, id)` derives the W address, which is then decoded again as a check.
2. The payment is `USDC_SAC.transfer(payer, W, amount)`.
3. The SAC emits topics `[transfer, from, C, asset]` and data `{amount: i128, to_muxed_id: u64}`.
4. A scanner reads `getEvents` by ledger range and saves the last scanned ledger, so downtime is recovered.
5. Each event is confirmed with `getTransaction` before anything is recorded.

There is one ingestion path. Submitting from checkout only triggers an early scan of that transaction's ledger.

## Database

`merchants`, `orders` (unique `muxed_id`), `payments` (unique `event_id`; unique `transaction_hash, event_index`),
`withdrawals` (unique `event_id`), `sync_state` (last scanned ledger). Amounts are `numeric(39,0)` atomic units;
identifiers are `numeric(20,0)`. Both are strings/BigInt in code.

Order status: `PENDING`, `PAID`, `EXCEPTION`, `EXPIRED`.
Payment outcome: `ACCEPTED`, `WRONG_AMOUNT`, `WRONG_ASSET`, `LATE`, `DUPLICATE`, `UNMATCHED`.

## API

| Area | Routes |
| --- | --- |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/logout`, `GET /auth/me`, `PATCH /auth/me` |
| Orders | `GET/POST /orders`, `GET /orders/:id` |
| Dashboard | `GET /dashboard`, `GET /payments`, `POST /payments/:id/resolve` |
| Vault | `GET /vault`, `POST /vault/deploy/{prepare,submit}`, `POST /vault/withdraw/{prepare,submit}` |
| Checkout (public) | `GET /checkout/:id`, `POST /checkout/:id/{prepare,submit}` |

## Testing

Rust unit tests for the contract, Jest unit tests for event decoding and classification, and a script that drives the
running API against Testnet with real USDC, including wrong amount, wrong asset, duplicate and downtime cases.
