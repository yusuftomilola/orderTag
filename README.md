# OrderTag

OrderTag gives every order its own Stellar payment address, then verifies each incoming USDC payment and matches it to
its order.

It uses the muxed contract addresses introduced in Stellar Protocol 30 (CAP-84). A merchant deploys one receiving
contract, called a vault. Each order gets a random 64-bit identifier, and combining the two gives a unique address
starting with `W`. The identifier comes back in the payment event, which tells OrderTag what the payment was for.

**Live site:** https://ordertag-production.up.railway.app

> OrderTag runs on **Stellar Testnet only**. The vault contract has not been audited. Do not use real funds.

## How a payment works

1. The merchant creates an order. The API derives its `W...` address with the Stellar SDK.
2. The customer opens `/pay/<order id>` and connects a wallet.
3. The API builds a `transfer` call on the USDC contract, with the `W...` address as the destination.
4. The customer's wallet signs it. The API checks that the signed call is unchanged and submits it.
5. The API reads the transfer event from Stellar RPC, confirms it against the transaction, and compares the asset,
   vault, identifier and amount with the order.
6. Only then does the order become `PAID`.

All orders share the vault's one balance. Identifiers say what a payment was for. They do not hold funds separately.

### Payments that are not accepted

| Result | Meaning |
| --- | --- |
| Wrong amount | More or less than the amount due |
| Wrong asset | Any token other than the order's USDC contract |
| Late | Arrived after the order expired |
| Duplicate | The order was already paid |
| No order | Sent to the vault without a known identifier |

These are recorded for the merchant to review. An order with a wrong payment can still be completed by a correct one.

## Architecture

```
Browser (Next.js) --/api--> NestJS API --> PostgreSQL
   |                            |
   | signs                      | builds, submits, verifies
Wallet extension           Stellar RPC (Testnet)
                                |
                   USDC contract <--> merchant's vault contract
```

| Folder | Contents |
| --- | --- |
| `contracts/vault` | Soroban vault contract (Rust, soroban-sdk 30.1) |
| `backend` | NestJS 11, TypeORM, PostgreSQL, `@stellar/stellar-sdk` 17.5 |
| `frontend` | Next.js 16, Tailwind CSS 4, TanStack Query, Zustand, React Hook Form, Zod |
| `docs` | [Status](docs/STATUS.md), [deployment](docs/DEPLOYMENT.md) and [implementation plan](docs/ORDER_TAG_IMPLEMENTATION_PLAN.md) |

The server never holds a signing key. Merchants deploy and withdraw with their own wallet.

## Run it locally

You need Node.js 22 or later and PostgreSQL 16.

```bash
docker compose up -d                  # or use your own PostgreSQL

cd backend
cp .env.example .env                  # then set JWT_SECRET
npm install
npm run build
npm run start:prod                    # http://localhost:4000, creates the tables on first start

cd ../frontend                        # in a second terminal
npm install
npm run dev                           # http://localhost:3000
```

### Backend environment variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Signs sessions. At least 32 characters. |
| `WEB_URL` | Public address of the web app, used in checkout links |
| `COOKIE_SECURE` | Set to `true` when served over HTTPS |
| `TRUST_PROXY` | Proxies allowed to report the client IP. Default `loopback`. |
| `CLIENT_IP_HEADER` | Header holding the visitor's address, for rate limits. `x-real-ip` on Railway, otherwise empty. |
| `STELLAR_RPC_URL` | Testnet RPC endpoint |
| `USDC_ISSUER` | Issuer of the accepted USDC. Default is Circle's Testnet issuer. |
| `VAULT_WASM_HASH` | Hash of the uploaded vault code |
| `SCAN_INTERVAL_MS` | How often to check for payments. Default 5000. |

The frontend has one variable, `API_URL`, which is read at build time.

## Try the demo

You need the [Varial](https://chromewebstore.google.com/detail/bcacfldlkkdogcmkkibnjlakofdplcbk) browser extension
(formerly Freighter), **version 5.52 or later**. Earlier versions cannot read `W...` addresses.

1. In Varial, switch to Test Net and fund your account with free XLM.
2. Create an account in OrderTag, then open **Vault** and choose **Connect wallet and deploy**.
3. Create an order and open its checkout link.
4. To pay, use an account with a USDC trustline and Testnet USDC from the [Circle faucet](https://faucet.circle.com).
5. Approve the payment. The checkout page and the dashboard both update once it is verified.
6. Withdraw from the **Vault** page.

Without a second wallet, you can pay an order from a script that uses a throwaway Testnet account:

```bash
cd backend && node scripts/pay.mjs <order id>
```

## The vault contract

| Function | Who can call it |
| --- | --- |
| `__constructor(owner, asset)` | Deployment, signed by `owner` |
| `withdraw(to, amount)` | `owner` only |
| `recover(token, to, amount)` | `owner` only. For tokens other than USDC sent by mistake |
| `balance()`, `owner()`, `asset()` | Anyone |

You only need these steps if you change the contract, or after a Testnet reset. They need Rust and Stellar CLI 30.0.1 or
later.

```bash
cd contracts
cargo test
stellar contract build
stellar keys generate deployer --network testnet --fund
stellar contract upload --network testnet --source deployer \
  --wasm target/wasm32v1-none/release/ordertag_vault.wasm
```

Put the printed hash in `VAULT_WASM_HASH`. Merchants then deploy their own vaults from the app.

On Windows, run Cargo from PowerShell. Git Bash has its own `link` command that hides the Visual Studio linker.

## Tests

```bash
cd contracts && cargo test            # contract authorization and limits
cd backend && npm test                # event decoding, classification, amounts
cd backend && npm run proof           # the muxed payment flow on Testnet, without the app
cd backend && npm run build && npm run test:testnet   # the whole API on Testnet
```

`npm run audit:payments` (after a build) checks every order in the database against Stellar. It changes nothing.

`test:testnet` uses the database in `.env` and real Testnet USDC, which it buys on the Stellar DEX. Stop the API first.
It covers wrong amounts, wrong assets, duplicates, late payments, tampered transactions, recovery after downtime,
rescanning, and unauthorized withdrawals.

## Evidence on Testnet

| Item | Link |
| --- | --- |
| Vault from the technical proof | [`CC3SZELF…AUHHU2`](https://stellar.expert/explorer/testnet/contract/CC3SZELFV3CMKEPOCWTSAQ7LXUSYHNGJWULGBKINGP75MHRAROAUHHU2) |
| Vault code hash | `e7b3932c390068bb0106fffaa85f4bf701d3d2b0fcfcf27f346c552a0485e0ac` |
| USDC contract | [`CBIELTK6…XQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |
| Payment of 1.25 USDC to a `W...` address | [`cb773b30…58e892`](https://stellar.expert/explorer/testnet/tx/cb773b30ca9a1934bb48b47e79c4bf878291019415f3e402c5036c2e4758e892) |
| Checkout payment of 25 USDC | [`a69fee39…7f5339`](https://stellar.expert/explorer/testnet/tx/a69fee39fdc5efb0c20b4d27a7317409df8557385fc9910ffe3d2ad8107f5339) |
| Wrong amount, not accepted | [`4ad42d99…3d60dd`](https://stellar.expert/explorer/testnet/tx/4ad42d991d66316d7d4dfb85c10d2c8389b2d8449ab7bc6387ccf7b3123d60dd) |
| Wrong asset, not accepted | [`f7a69319…7db237`](https://stellar.expert/explorer/testnet/tx/f7a6931927eeaa60089a70ebdf6dc0f5e0def5e13b5ca395f81172657f7db237) |
| Owner withdrawal | [`d281cfc4…54affd`](https://stellar.expert/explorer/testnet/tx/d281cfc49c913a0cee831f05e224b883af32c11a55a07ccf1e508d32fd54affd) |

These transactions were signed by throwaway test keys in scripts, not by the wallet extension. Testnet is reset from time
to time, after which these links stop working.

## Known limits

- RPC keeps a limited event history. If the API is down for longer than that, the missed ledgers cannot be read, and the
  dashboard shows a warning with the range.
- Paying needs a desktop browser with the extension. Checkout displays well on phones, but the extension is not
  available there.
- A regular Stellar payment cannot be sent to a `W...` address. It must be a contract transfer.
- There are no merchant webhooks, refunds, password resets or email verification yet.
- Run one API instance. Several would stay correct, but would repeat each other's scanning.
