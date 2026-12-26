"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleCheck, LoaderCircle, Printer, Wallet } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ApiError, type Checkout, api } from "@/lib/api";
import { explorerTx, formatAmount, formatDate, outcomeText, shorten } from "@/lib/format";
import { useUi } from "@/lib/store";
import { WALLET_INSTALL_URL, WALLET_MIN_VERSION, WalletMissingError, connectWallet, signAndSubmit } from "@/lib/wallet";
import { Logo } from "./logo";
import { Button, CopyButton, Details, Empty, LoadError, Loading, Notice, PaymentAddress, TxLink } from "./ui";

export function CheckoutView() {
  const { id } = useParams<{ id: string }>();
  const [sentHash, setSentHash] = useState<string>();
  const { data: order, error, refetch } = useQuery({
    queryKey: ["checkout", id],
    queryFn: () => api<Checkout>(`/checkout/${id}`),
    refetchInterval: (query) => (query.state.data?.status === "PAID" ? false : sentHash ? 2000 : 5000),
  });

  if (error && !order) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      return <Empty title="Payment link not found">Check the link, or ask the seller for a new one.</Empty>;
    }
    return <LoadError error={error} retry={refetch} />;
  }
  if (!order) return <Loading />;

  return (
    <>
      <div className="mb-5 flex items-center justify-between gap-4">
        <p className="min-w-0 truncate font-semibold">{order.merchantName}</p>
        <span className="shrink-0 rounded-full bg-idle-soft px-3 py-1 text-xs font-medium text-muted">Stellar Testnet</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="border-b border-line px-6 py-7">
          <p className="text-sm text-muted">{order.status === "PAID" ? "Amount paid" : "Amount due"}</p>
          <h1 className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">
            {formatAmount(order.amount)} <span className="text-xl font-medium text-muted">{order.assetCode}</span>
          </h1>
          <p className="mt-4 text-sm break-words">{order.description}</p>
          <p className="mt-1 text-sm text-muted">Order {order.orderReference}</p>
        </div>
        {order.status === "PAID" ? <Receipt order={order} /> : <Payment order={order} sentHash={sentHash} onSent={setSentHash} />}
      </div>
      <p className="mt-6 flex items-center justify-center gap-2 text-sm text-muted">
        Payments by <Logo className="text-sm text-ink" />
      </p>
    </>
  );
}

function Payment({ order, sentHash, onSent }: { order: Checkout; sentHash?: string; onSent: (hash?: string) => void }) {
  const { walletAddress, setWalletAddress } = useUi();
  const [step, setStep] = useState<"approve" | "submit">("approve");
  const connect = useMutation({ mutationFn: connectWallet, onSuccess: setWalletAddress });
  const pay = useMutation({
    mutationFn: async (address: string) => {
      setStep("approve");
      return signAndSubmit(`/checkout/${order.id}`, address, { payer: address }, () => setStep("submit"));
    },
    onSuccess: (result) => onSent(result.hash),
  });

  // Only the server's order status decides success. A sent transaction is still "checking".
  const rejected = order.payment && order.payment.outcome !== "ACCEPTED" ? order.payment : null;
  const checking = sentHash && rejected?.transactionHash !== sentHash;
  if (checking) {
    return (
      <div role="status" className="space-y-3 px-6 py-8 text-center">
        <LoaderCircle className="mx-auto size-7 animate-spin text-brand" aria-hidden />
        <p className="font-medium">Checking your payment on Stellar</p>
        <p className="text-sm text-muted">Your transaction was sent. Do not pay again. This page updates by itself.</p>
        <TxLink hash={sentHash} />
      </div>
    );
  }
  if (order.status === "EXPIRED") {
    return <Empty title="This payment link has expired">Ask {order.merchantName} for a new one. Do not send a payment to this order.</Empty>;
  }

  const error = connect.error ?? pay.error;
  return (
    <div className="space-y-5 px-6 py-6">
      {rejected && (
        <Notice>
          <p className="font-semibold">{outcomeText[rejected.outcome].label}: this order is not paid</p>
          <p className="mt-1">
            {outcomeText[rejected.outcome].detail} Contact {order.merchantName} about{" "}
            <a href={explorerTx(rejected.transactionHash)} target="_blank" rel="noreferrer" className="font-medium underline">
              transaction {shorten(rejected.transactionHash, 4)}
            </a>
            .
          </p>
        </Notice>
      )}
      {error && (
        <Notice tone="danger">
          {error.message}{" "}
          {error instanceof WalletMissingError && (
            <a href={WALLET_INSTALL_URL} target="_blank" rel="noreferrer" className="font-semibold underline">
              Get Varial
            </a>
          )}
        </Notice>
      )}
      {walletAddress ? (
        <>
          <div className="flex items-center justify-between rounded-md bg-canvas px-4 py-3 text-sm">
            <span>
              Paying from <span className="font-mono text-[13px]">{shorten(walletAddress, 4)}</span>
            </span>
            <button
              onClick={() => {
                pay.reset();
                connect.mutate();
              }}
              disabled={pay.isPending || connect.isPending}
              className="font-medium text-brand hover:underline disabled:opacity-55"
            >
              Change
            </button>
          </div>
          <Button className="h-12 w-full text-base" busy={pay.isPending} onClick={() => pay.mutate(walletAddress)}>
            {!pay.isPending
              ? `Pay ${formatAmount(order.amount)} ${order.assetCode}`
              : step === "approve"
                ? "Approve in your wallet"
                : "Sending to Stellar"}
          </Button>
        </>
      ) : (
        <Button className="h-12 w-full text-base" busy={connect.isPending} onClick={() => connect.mutate()}>
          {!connect.isPending && <Wallet className="size-5" aria-hidden />} Connect wallet
        </Button>
      )}
      <p className="text-sm text-muted">
        Pay from a desktop browser with the Varial extension (formerly Freighter), version {WALLET_MIN_VERSION} or later, on Test Net.
      </p>
      {order.expiresAt && <p className="text-sm text-muted">Pay before {formatDate(order.expiresAt)}.</p>}
      <details className="text-sm">
        <summary className="font-medium text-muted hover:text-ink">Payment address</summary>
        <div className="mt-3 flex items-start gap-2 rounded-md bg-canvas p-3">
          <PaymentAddress address={order.paymentAddress} />
          <CopyButton value={order.paymentAddress} label="Payment address" />
        </div>
        <p className="mt-2 text-muted">
          This address only works with USDC contract transfers. A regular Stellar payment to it will be refused.
        </p>
      </details>
    </div>
  );
}

function Receipt({ order }: { order: Checkout }) {
  const payment = order.payment!;
  return (
    <>
      <div role="status" className="flex items-center gap-3 bg-brand-soft px-6 py-4 text-brand-dark">
        <CircleCheck className="size-6 shrink-0" aria-hidden />
        <div>
          <p className="font-semibold">Payment confirmed</p>
          <p className="text-sm">Verified on Stellar Testnet and matched to this order.</p>
        </div>
      </div>
      <Details
        rows={[
          ["Paid to", order.merchantName],
          ["Date", formatDate(order.paidAt!)],
          ["From", <span key="f" className="font-mono text-[13px] break-all">{payment.senderAddress}</span>],
          ["Transaction", <TxLink key="t" hash={payment.transactionHash} full />],
          ["Ledger", payment.ledgerSequence],
          ["Order identifier", <span key="o" className="font-mono text-[13px]">{order.muxedId}</span>],
        ]}
      />
      <div className="no-print border-t border-line px-6 py-4">
        <Button variant="secondary" onClick={() => window.print()} className="w-full">
          <Printer className="size-4" aria-hidden /> Print receipt
        </Button>
      </div>
    </>
  );
}
