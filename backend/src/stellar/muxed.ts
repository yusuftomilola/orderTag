import { randomBytes } from 'node:crypto';
import { StrKey, encodeMuxedContractAddress, extractBaseAddress } from '@stellar/stellar-sdk';

/** A random, non-zero unsigned 64-bit identifier as a decimal string. */
export function randomMuxedId(): string {
  let id = 0n;
  while (id === 0n) id = randomBytes(8).readBigUInt64BE();
  return id.toString();
}

/** Splits a W... address into its contract address and identifier. */
export function decodePaymentAddress(address: string): { contract: string; muxedId: string } {
  const raw = Buffer.from(StrKey.decodeMuxedContract(address));
  return { contract: extractBaseAddress(address), muxedId: raw.readBigUInt64BE(32).toString() };
}

/** Derives an order's W... address and checks that it decodes to its inputs. */
export function paymentAddress(contract: string, muxedId: string): string {
  const address = encodeMuxedContractAddress(contract, muxedId);
  const decoded = decodePaymentAddress(address);
  if (decoded.contract !== contract || decoded.muxedId !== muxedId) {
    throw new Error('Muxed contract address failed its round-trip check');
  }
  return address;
}
