# OrderTag status

Last updated: 26 December 2026

## Done

- [x] Vault contract, with 4 unit tests
- [x] Proof that a `W...` address can be paid in Testnet USDC and the order identifier read back
- [x] Vault code uploaded to Stellar Testnet
- [x] API: accounts, orders, checkout, payment verification, withdrawals (23 unit tests)
- [x] Web app: dashboard, orders, transactions, vault, settings, checkout, receipt
- [x] End-to-end test on Testnet, 16 checks (`npm run test:testnet`)
- [x] README, and one repository for the whole project
- [x] Hosting plan ([DEPLOYMENT.md](DEPLOYMENT.md)), with rate limiting tested through the web proxy locally

## In progress

- [ ] **Test with the real wallet.** Everything so far was signed by throwaway test keys. Using Varial (formerly
      Freighter) 5.52 or later: deploy a vault, pay an order, withdraw.
- [ ] **Deployment.** The plan is ready. It needs a GitHub repository and a Railway account.

## To do

1. [ ] First commit, then push to GitHub
2. [ ] Deploy to Railway by following [DEPLOYMENT.md](DEPLOYMENT.md)
3. [ ] Repeat the real wallet test on the deployed site
4. [ ] Add the live address to the README
5. [ ] Record the demo video, once everything above is done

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
