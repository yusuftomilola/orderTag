# OrderTag status

Last updated: 26 December 2026

## Done

- [x] Vault contract, with 6 unit tests
- [x] Proof that a `W...` address can be paid in Testnet USDC and the order identifier read back
- [x] Vault code uploaded to Stellar Testnet
- [x] API: accounts, orders, checkout, payment verification, withdrawals (23 unit tests)
- [x] Web app: dashboard, orders, transactions, vault, settings, checkout, receipt
- [x] End-to-end test on Testnet, 22 checks (`npm run test:testnet`)
- [x] README, and one repository for the whole project
- [x] Pushed to GitHub: https://github.com/yusuftomilola/orderTag
- [x] Deployed to Railway: https://ordertag-production.up.railway.app ([how it is set up](DEPLOYMENT.md))
- [x] Checked on the live site with test keys: sign-up, vault, order, payment, withdrawal and rate limits
- [x] Vault owners can move out tokens sent by mistake (vaults deployed from 26 December 2026, second version)
- [x] Checkout adds USDC to a wallet, warns about a low balance, and names what arrived when a payment is refused
- [x] `npm run audit:payments`: checks every order in the database against Stellar
- [x] Tested with a real Varial wallet on the live site: vault, payment, withdrawal
- [x] Demo video recorded on the live site (3:22, captions, no voice), on [YouTube](https://www.youtube.com/watch?v=A_orYS4xEeQ)
- [x] One-click refunds for payments that were not accepted
- [x] Guided demo at `/demo`, with built-in Testnet wallets
- [x] `docker compose up --build` runs everything, tested from a clean copy
- [x] MIT licence, and a README section for judges

## To do

1. [x] Submitted to Stellar Hacks: Full Orbit on 26 December 2026. The repository is judged as it stands at the deadline, 29 December, 21:00 (UTC+1)
2. [ ] Set a spending limit in Railway

## Later

- Signed webhooks with retries, so a merchant's own system hears about payments
- Password reset and email verification
- Paying from a phone with your own wallet
- Refunding accepted payments
- A contract audit, needed before any use with real funds
