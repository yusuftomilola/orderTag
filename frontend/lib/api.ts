export type OrderStatus = "PENDING" | "PAID" | "EXCEPTION" | "EXPIRED";
export type PaymentOutcome = "ACCEPTED" | "WRONG_AMOUNT" | "WRONG_ASSET" | "LATE" | "DUPLICATE" | "UNMATCHED";

export interface Merchant {
  id: string;
  businessName: string;
  email: string;
  walletAddress: string | null;
  vaultContractAddress: string | null;
  network: string;
  createdAt: string;
}

export interface Order {
  id: string;
  orderReference: string;
  customerName: string | null;
  customerEmail: string | null;
  description: string;
  amount: string;
  assetCode: string;
  muxedId: string;
  paymentAddress: string;
  status: OrderStatus;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  checkoutUrl: string;
}

export interface Payment {
  id: string;
  outcome: PaymentOutcome;
  orderId: string | null;
  orderReference: string | null;
  transactionHash: string;
  eventIndex: number;
  senderAddress: string;
  destinationContractAddress: string;
  muxedId: string | null;
  assetContractAddress: string;
  /** Null for tokens OrderTag does not recognise. `amount` is then in the token's smallest units. */
  assetCode: string | null;
  amount: string;
  expected: { amount: string; assetCode: string } | null;
  ledgerSequence: number;
  ledgerClosedAt: string;
  verifiedAt: string;
  resolvedAt: string | null;
  /** Set once a refund is sent. It is only complete when `refundedAt` is set too. */
  refundTransactionHash: string | null;
  refundedAt: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Dashboard {
  totalOrders: number;
  paidOrders: number;
  pendingOrders: number;
  openExceptions: number;
  collected: string;
  assetCode: string;
  activity: { date: string; amount: string; count: number }[];
  recentPayments: Payment[];
  sync: { lastLedger: number | null; lastSuccessAt: string | null; gap: { from: number; to: number } | null };
}

export interface Vault {
  address: string | null;
  walletAddress: string | null;
  network: string;
  assetCode: string;
  assetContractAddress: string;
  balance: string | null;
  withdrawals: { id: string; transactionHash: string; destinationAddress: string; amount: string; ledgerClosedAt: string; isRefund: boolean }[];
}

export interface OtherTokens {
  canRecover: boolean;
  tokens: { token: string; code: string | null; amount: string; amountAtomic: string }[];
}

export interface Checkout {
  id: string;
  merchantName: string;
  network: string;
  orderReference: string;
  description: string;
  amount: string;
  assetCode: string;
  paymentAddress: string;
  muxedId: string;
  status: OrderStatus;
  expiresAt: string | null;
  paidAt: string | null;
  payment: {
    outcome: PaymentOutcome;
    transactionHash: string;
    senderAddress: string;
    ledgerSequence: number;
    assetCode: string | null;
    amount: string;
    refundTransactionHash: string | null;
  } | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, "Could not reach OrderTag. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const fallback = response.status === 429 ? "Too many attempts. Wait a minute and try again." : "Something went wrong. Try again.";
    const message = response.status < 500 || response.status === 503 ? data?.message : undefined;
    throw new ApiError(response.status, response.status === 429 ? fallback : (message ?? fallback));
  }
  return data as T;
}
