import { Asset, Networks, StrKey } from '@stellar/stellar-sdk';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv({ quiet: true });

const env = z
  .object({
    PORT: z.coerce.number().int().default(4000),
    WEB_URL: z.string().url().default('http://localhost:3000'),
    DATABASE_URL: z.string().min(1),
    JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
    COOKIE_SECURE: z.enum(['true', 'false']).default('false'),
    TRUST_PROXY: z.string().default('loopback'),
    CLIENT_IP_HEADER: z.string().default(''),
    STELLAR_RPC_URL: z.string().url().default('https://soroban-testnet.stellar.org'),
    USDC_ISSUER: z.string().refine((v) => StrKey.isValidEd25519PublicKey(v), 'must be a G... address'),
    VAULT_WASM_HASH: z.string().regex(/^[0-9a-f]{64}$/, 'must be a 64-character hex hash'),
    SCAN_INTERVAL_MS: z.coerce.number().int().min(1000).default(5000),
  })
  .parse(process.env);

const usdc = new Asset('USDC', env.USDC_ISSUER);

export const config = {
  port: env.PORT,
  webUrl: env.WEB_URL.replace(/\/$/, ''),
  databaseUrl: env.DATABASE_URL,
  jwtSecret: env.JWT_SECRET,
  cookieSecure: env.COOKIE_SECURE === 'true',
  trustProxy: env.TRUST_PROXY,
  clientIpHeader: env.CLIENT_IP_HEADER,
  rpcUrl: env.STELLAR_RPC_URL,
  scanIntervalMs: env.SCAN_INTERVAL_MS,
  vaultWasmHash: env.VAULT_WASM_HASH,
  // The MVP runs on Testnet only, so the network is deliberately not configurable.
  network: 'TESTNET',
  networkPassphrase: Networks.TESTNET as string,
  asset: usdc,
  assetCode: 'USDC',
  assetDecimals: 7,
  assetContract: usdc.contractId(Networks.TESTNET),
  xlmContract: Asset.native().contractId(Networks.TESTNET),
};
