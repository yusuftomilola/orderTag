"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { type Payment, type Vault, api } from "@/lib/api";
import { describeAmount } from "@/lib/format";
import { toast } from "@/lib/store";
import { connectOwner, signAndSubmit } from "@/lib/wallet";
import { ConfirmDialog, Notice, TxLink } from "./ui";

/** Sends a payment that was not accepted back to whoever sent it. */
export function Refund({ payment }: { payment: Payment }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data: vault } = useQuery({ queryKey: ["vault"], queryFn: () => api<Vault>("/vault") });
  const refund = useMutation({
    mutationFn: async () => {
      const wallet = await connectOwner(vault!.walletAddress!);
      return signAndSubmit(`/payments/${payment.id}/refund`, wallet, {});
    },
    onSuccess: (result) => {
      toast(result.status === "SUCCESS" ? "Refund sent" : "Refund sent. This page updates once Stellar confirms it.");
      setOpen(false);
      return queryClient.invalidateQueries();
    },
  });

  if (payment.outcome === "ACCEPTED") return null;
  if (payment.refundedAt) {
    return (
      <span className="inline-flex items-center gap-2">
        Refunded <TxLink hash={payment.refundTransactionHash!} />
      </span>
    );
  }
  if (payment.refundTransactionHash) return <span>Refund being confirmed</span>;
  return (
    <>
      <button onClick={() => setOpen(true)} disabled={!vault} className="text-sm font-medium text-brand hover:underline disabled:opacity-55">
        Refund sender
      </button>
      <ConfirmDialog
        open={open}
        title="Refund this payment"
        confirmLabel="Refund"
        busy={refund.isPending}
        onConfirm={() => refund.mutate()}
        onClose={() => {
          setOpen(false);
          refund.reset();
        }}
      >
        {refund.error && (
          <div className="mb-3">
            <Notice tone="danger">{refund.error.message}</Notice>
          </div>
        )}
        <p>
          Send <strong>{describeAmount(payment.amount, payment.assetCode)}</strong> from your vault back to the account it came from:
        </p>
        <p className="mt-2 rounded-md bg-canvas p-3 font-mono text-[13px] break-all">{payment.senderAddress}</p>
        <p className="mt-3 text-muted">
          If the customer paid from an exchange, ask them for an address first: the exchange may not credit a refund to them. This cannot
          be undone.
        </p>
      </ConfirmDialog>
    </>
  );
}
