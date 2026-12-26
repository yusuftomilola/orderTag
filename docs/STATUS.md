# OrderTag status

Last updated: 26 December 2026

## Done

- [x] Vault contract, with 6 unit tests
- [x] Proof that a `W...` address can be paid in Testnet USDC and the order identifier read back
- [x] Vault code uploaded to Stellar Testnet
- [x] API: accounts, orders, checkout, payment verification, withdrawals (23 unit tests)
- [x] Web app: dashboard, orders, transactions, vault, settings, checkout, receipt
- [x] End-to-end test on Testnet, 18 checks (`npm run test:testnet`)
- [x] README, and one repository for the whole project
- [x] Pushed to GitHub: https://github.com/yusuftomilola/orderTag
- [x] Deployed to Railway: https://ordertag-production.up.railway.app ([how it is set up](DEPLOYMENT.md))
- [x] Checked on the live site with test keys: sign-up, vault, order, payment, withdrawal and rate limits
- [x] Vault owners can move out tokens sent by mistake (vaults deployed from 26 December 2026, second version)
- [x] Checkout adds USDC to a wallet, warns about a low balance, and names what arrived when a payment is refused
- [x] `npm run audit:payments`: checks every order in the database against Stellar

## In progress

- [ ] **Test with the real wallet.** Everything so far was signed by throwaway test keys. Using Varial (formerly
      Freighter) 5.52 or later. Deploying a vault worked. Still to do: pay an order from the checkout page, withdraw.

## To do

1. [ ] Finish the real wallet test above, on the live site
2. [ ] Set a spending limit in Railway
3. [ ] Record the demo video

### Demo video outline

About three minutes, using two wallet accounts: one for the merchant and one for the customer.

1. The problem: payments arrive, but which order is each one for?
2. Create an account and deploy a vault from the merchant wallet.
3. Create an order. Point out the order-specific end of its `W...` address.
4. Open the checkout link, connect the customer wallet and pay.
5. Show the order turning to Paid, then open the transaction on Stellar Expert.
6. Show a payment that was not accepted, such as a wrong amount.
7. Withdraw from the vault.

Before recording, fund the customer account with Testnet USDC and deploy a spare vault in case Testnet is slow.

## Later

- Signed webhooks with retries, so a merchant's own system hears about payments
- Password reset and email verification
- Paying from a phone
- A contract audit, needed before any use with real funds
