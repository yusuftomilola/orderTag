import type { PaymentOutcome } from "./api";

export const explorerTx = (hash: string) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
export const explorerContract = (address: string) => `https://stellar.expert/explorer/testnet/contract/${address}`;

export const shorten = (value: string, size = 6) => `${value.slice(0, size)}…${value.slice(-size)}`;

/** Adds thousands separators to a decimal string without converting it to a float. */
export function formatAmount(value: string) {
  const [whole, fraction] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${grouped}.${fraction}` : grouped;
}

/** Names an amount received, including tokens OrderTag does not recognise. */
export const describeAmount = (value: string, asset: string | null) =>
  asset ? `${formatAmount(value)} ${asset}` : `${formatAmount(value)} units of an unknown token`;

const dateTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
export const formatDate = (value: string) => dateTime.format(new Date(value));

export const outcomeText: Record<PaymentOutcome, { label: string; detail: string }> = {
  ACCEPTED: { label: "Matched", detail: "Verified on Stellar and matched to its order." },
  WRONG_AMOUNT: { label: "Wrong amount", detail: "The amount received is not the amount due, so the order was not marked as paid." },
  WRONG_ASSET: { label: "Wrong asset", detail: "This was not the USDC asset the order asks for, so it was not accepted." },
  LATE: { label: "Late", detail: "The payment arrived after the order expired." },
  DUPLICATE: { label: "Duplicate", detail: "The order was already paid when this payment arrived." },
  UNMATCHED: { label: "No order", detail: "The payment reached your vault without a known order identifier." },
};
