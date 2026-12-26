# Deploying OrderTag

Everything runs in one Railway project: the web app, the API and PostgreSQL.

| Part | Where it runs |
| --- | --- |
| Contracts | Stellar Testnet. **Already done, nothing to host.** |
| Web app | Railway service `web`, public |
| API | Railway service `api`, private |
| Database | Railway PostgreSQL |

## Contracts

Contracts live on the Stellar network, not on a server. The vault code is already on Testnet, and `VAULT_WASM_HASH`
points to it. Each merchant deploys their own vault from the Vault page.

Testnet is reset from time to time, which removes the code and all vaults. After a reset, upload the code again (see the
README) and start with an empty database.

## Why not Netlify and Neon

- **Neon:** the API checks for payments every 5 seconds, so the database never goes idle. Neon's free plan includes 100
  compute hours a month, about 400 hours at the smallest size, and a month has about 730. Payments would stop being
  recorded partway through the month. A paid Neon plan works.
- **Netlify:** the web app forwards `/api` calls to the API. Railway replaces the client address on public requests, so
  the API would see Netlify's address for every visitor and they would share one rate limit. With both on Railway, the
  calls use its private network and each visitor keeps their own limit.

## Steps

These have not been run on Railway yet. Setting names there may differ slightly.

1. Push the repository to GitHub.
2. In Railway, create a project and add a **PostgreSQL** database.
3. Add a service from the GitHub repository, named `api`:
   - Root directory: `/backend`
   - Build command: `npm run build`
   - Start command: `npm run start:prod`
   - Health check path: `/api/health`
   - Do **not** give it a public domain
   - Turn off sleeping. The API has to keep running to see payments.
   - Variables:

     | Name | Value |
     | --- | --- |
     | `PORT` | `4000` |
     | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
     | `JWT_SECRET` | A new random value. Do not reuse your local one. |
     | `WEB_URL` | The web app's address, from step 5 |
     | `COOKIE_SECURE` | `true` |
     | `TRUST_PROXY` | `loopback, uniquelocal, 100.64.0.0/10` |
     | `USDC_ISSUER`, `VAULT_WASM_HASH` | Copy from `backend/.env.example` |

4. Add a second service from the same repository, named `web`:
   - Root directory: `/frontend`
   - Build command: `npm run build`
   - Start command: `npm run start`
   - Variable `API_URL`: `http://api.railway.internal:4000`. It is read at build time, so set it before the first build
     and redeploy after changing it.
5. Generate a public domain for `web`. Put it in the API's `WEB_URL`, with `https://`, and redeploy `api`.

The API creates its own tables on first start.

## Check it

1. Open `https://<your domain>/api/health`. `lastScanAt` should be a few seconds old.
2. Create an account, deploy a vault, and pay an order.
3. Rate limits: enter a wrong password until you see "Too many attempts". From another network, such as a phone on
   mobile data, signing in should still work.

## Cost

Railway's Hobby plan was $5 a month including $5 of usage when checked in December 2026, with a one-time $5 trial for new
accounts. Usage above that is billed, so set a spending limit and check the
[current prices](https://railway.com/pricing).
