# OrderTag

OrderTag tells a business which order each Stellar USDC payment is for. Every order gets its own payment address, and
OrderTag verifies and matches each payment on the blockchain by itself.

**[Try the live demo](https://ordertag-production.up.railway.app/demo)**: about two minutes, no wallet extension and no
sign-up.

**[Watch the video](https://www.youtube.com/watch?v=A_orYS4xEeQ)**: the same demo recorded on the live site, with captions
and no sound.

> OrderTag runs on **Stellar Testnet only**. The vault contract has not been audited. Do not use real funds.

## For judges

1. Open the [live demo](https://ordertag-production.up.railway.app/demo) and choose **Start the demo**. It creates a shop,
   deploys that shop's own vault on Testnet, and adds two orders.
2. Pay the first order as the customer, using the built-in demo wallet. Watch the order turn to Paid.
3. Pay the second order wrongly, on purpose, with the wrong token or the wrong amount.
4. As the shop, see what arrived and what was expected, then choose **Refund sender**.

Every payment, refund and vault in the demo is a real Testnet transaction, linked to Stellar Expert. Nothing is mocked.
To run it yourself, see [How to run](#how-to-run). Contract IDs and transactions are under
[Evidence on Testnet](#evidence-on-testnet), and what is missing is under [Known limits](#known-limits).

Built for Stellar Hacks: Full Orbit, on the muxed contract addresses that arrived with Protocol 30.

### Why refunds are here

The first time the author paid an order on the live site with a real wallet, they sent
[110 XLM instead of 20 USDC](https://stellar.expert/explorer/testnet/tx/5f7cc860cc1441942a7aa96c4fcafdec0d249a1a8dcead83dcdc9b6783946725).
OrderTag matched it to the right order and refused to call it paid. But the vault could only release USDC, so that XLM is
still stuck in it today.

It was test money, and a mistake any customer could make. The vault can now release any token when its owner asks, and
one click sends a wrong payment back to whoever sent it.

## The problem

A business that takes stablecoin payments usually shares one wallet address with everyone. Payments then arrive without
saying what they are for. If five customers each send 20 USDC for a ticket, the wallet shows five identical payments, and
someone has to work out who paid for what.

The usual ways around this each have a cost:

| Approach | What goes wrong |
| --- | --- |
| Ask customers to add a memo or reference | People forget it or mistype it, and the payment cannot be matched |
| Ask customers for a screenshot or transaction link | Slow to check by hand, and screenshots can be faked |
| Match by amount and time | Fails as soon as two orders cost the same |
| Create a new wallet for every order | Each one must be funded and its key protected, then its money collected |

For the business that means late deliveries, manual bookkeeping, and disputes over payments nobody can place.

## The solution

OrderTag puts the order's identity in the address itself, so the customer has nothing to remember.

- **One address per order, one place for the money.** A merchant deploys a single receiving contract, called a vault.
  Each order gets a random 64-bit identifier, and combining the two gives a unique address starting with `W`. All
  payments land in the same vault, with no extra wallets to manage.
- **Matching is automatic.** The identifier comes back in the payment event on Stellar, which says exactly which order
  was paid.
- **Nothing is taken on trust.** An order becomes paid only after OrderTag's server has checked the payment on Stellar
  itself. A screenshot, or a message from the customer's browser, is never enough.
- **Mistakes are caught, and can be undone.** Wrong amounts, wrong tokens, late and repeated payments are flagged with
  the reason, and the merchant can refund the sender in one click.
- **Merchants keep control.** Only the merchant's own wallet can withdraw. OrderTag never holds a key.

It is for anyone who sells by order or invoice and accepts USDC, such as ticket sellers, online shops and freelancers.

This became possible with the muxed contract addresses introduced in Stellar Protocol 30 (CAP-84), which let one contract
receive payments under many addresses.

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

These are recorded for the merchant to review, showing what arrived and what was expected. An order with a wrong payment
can still be completed by a correct one.

### Refunds

The merchant can return any payment that was not accepted. The token, amount and destination come from the payment that
was recorded on Stellar, and cannot be edited. The merchant's own wallet signs.

The server reserves the payment for one transaction before sending it, so clicking twice, or in two tabs, pays out once.
A refund counts as done only when Stellar confirms it. If the server stops in between, it checks when it is back.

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
| `docker` | Builds both apps for `docker compose` |
| `docs` | [Status](docs/STATUS.md), [deployment](docs/DEPLOYMENT.md) and [implementation plan](docs/ORDER_TAG_IMPLEMENTATION_PLAN.md) |

The server never holds a signing key. Merchants deploy and withdraw with their own wallet.

## How to run

You need Docker. There is nothing to configure and no keys to supply.

```bash
docker compose up --build
```

Then open http://localhost:3000 and choose **Try the demo**. If port 3000 is taken, run
`WEB_PORT=3001 docker compose up --build` and use that port instead.

The first build downloads its dependencies, so it can take several minutes. The app needs internet access, because it
works with the real Stellar Testnet.

### Without Docker

You need Node.js 22.12 or later and PostgreSQL 16.

```bash
# Only if you have no PostgreSQL of your own
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db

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

## Use it with your own wallet

You need the [Varial](https://chromewebstore.google.com/detail/bcacfldlkkdogcmkkibnjlakofdplcbk) browser extension
(formerly Freighter), **version 5.52 or later**. Earlier versions cannot read `W...` addresses.

1. In Varial, switch to Test Net and fund your account with free XLM.
2. Create an account in OrderTag, then open **Vault** and choose **Connect wallet and deploy**.
3. Create an order and open its checkout link.
4. Connect a wallet at checkout. If it cannot hold USDC yet, choose **Add USDC to wallet**, then get free Testnet USDC
   from the [Circle faucet](https://faucet.circle.com).
5. Choose **Pay** and approve it. Do not send by hand from the wallet, where it is easy to pick the wrong token.
   The checkout page and the dashboard both update once it is verified.
6. Withdraw from the **Vault** page.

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
rescanning, refunds (including two sent at once and one interrupted), recovering mistaken tokens, adding USDC to a new
wallet, and unauthorized withdrawals.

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
| Wrong token refunded to its sender | [`fcaaa19a…1e005f`](https://stellar.expert/explorer/testnet/tx/fcaaa19ac0d92ef15cacdb457b91f6a23a7ac1ac810a10a2490b7a04691e005f) |
| Wrong amount refunded to its sender | [`6e8ee71e…5b9638`](https://stellar.expert/explorer/testnet/tx/6e8ee71e9938dc18e3a07823e20caa1f34de6636fc8312839a1df3d3ac5b9638) |
| Live demo: 20 USDC paid from the demo wallet | [`e1b5623f…0d84e3`](https://stellar.expert/explorer/testnet/tx/e1b5623fe00c425fa19b8fbf0903652eb4ef2f6dc5fc296d48bc62ce530d84e3) |
| Live demo: 5 XLM sent by mistake | [`401985b2…e96764`](https://stellar.expert/explorer/testnet/tx/401985b28bd21d68df9d2d1957ffd5142f61ab6376f773dfc1af9660a7e96764) |
| Live demo: that 5 XLM refunded | [`ed6ea185…3b9516`](https://stellar.expert/explorer/testnet/tx/ed6ea185021855252c0e7503cd3f8c09c08b95813e325aff5ab7a83f5e3b9516) |
| Owner recovered XLM sent by mistake | [`c5d78efe…268b7d`](https://stellar.expert/explorer/testnet/tx/c5d78efe0ab6b33c371cca19b5e952b807d2284663a2df10cbc4e9bbf5268b7d) |
| Payment of 20 USDC on the live site, from the wallet extension | [`8ea309f1…96362f`](https://stellar.expert/explorer/testnet/tx/8ea309f12141010dff3fc1848b7855eb90bbfeadbc25808d76c0b01b9796362f) |
| 110 XLM sent to a 20 USDC order on the live site, not accepted | [`5f7cc860…946725`](https://stellar.expert/explorer/testnet/tx/5f7cc860cc1441942a7aa96c4fcafdec0d249a1a8dcead83dcdc9b6783946725) |
| Withdrawal on the live site, from the wallet extension | [`8edc400d…fc3442`](https://stellar.expert/explorer/testnet/tx/8edc400ddf3da3c9c3eb7d2e9fcbbaf26f9f330ff6d363f122623f077ffc3442) |

The live demo transactions were signed by the built-in demo wallet, and the last three in the table by the wallet
extension. The rest were signed by throwaway test keys in scripts. Testnet is reset from time to time, after which these
links stop working.

## Known limits

- RPC keeps a limited event history. If the API is down for longer than that, the missed ledgers cannot be read, and the
  dashboard shows a warning with the range.
- Paying with your own wallet needs a desktop browser with the extension. The demo wallet needs neither.
- A regular Stellar payment cannot be sent to a `W...` address. It must be a contract transfer.
- Accepted payments cannot be refunded from OrderTag yet. The merchant can withdraw and send the money back by hand.
- A refund goes to the account that paid. If that was an exchange, the exchange may not credit the customer, and the
  merchant is warned about this first.
- Demo wallets keep their key in the browser's storage. They are for Testnet only.
- There are no merchant webhooks, password resets or email verification yet.
- A vault's code cannot be upgraded. Vaults deployed before `recover` was added can only release USDC.
- Run one API instance. Several would stay correct, but would repeat each other's scanning.

## Licence

[MIT](LICENSE)
