"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type Payment, api } from "@/lib/api";
import { formatDate, outcomeText, shorten } from "@/lib/format";
import { toast } from "@/lib/store";
import { Amount, OutcomeBadge, TxLink } from "./ui";

export function PaymentsTable({ payments }: { payments: Payment[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-muted">
          <tr>
            {["Result", "Order", "Amount", "From", "Transaction", "Date"].map((h) => (
              <th key={h} className="px-5 py-3 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {payments.map((p) => (
            <tr key={p.id}>
              <td className="px-5 py-3" title={outcomeText[p.outcome].detail}>
                <OutcomeBadge payment={p} />
              </td>
              <td className="px-5 py-3 whitespace-nowrap">
                {p.orderId ? (
                  <Link href={`/orders/${p.orderId}`} className="font-medium hover:underline">
                    {p.orderReference}
                  </Link>
                ) : (
                  <span className="text-muted">None</span>
                )}
              </td>
              <td className="px-5 py-3">
                <Amount value={p.amount} asset={p.assetCode} />
              </td>
              <td className="px-5 py-3 font-mono text-[13px]" title={p.senderAddress}>
                {shorten(p.senderAddress, 4)}
              </td>
              <td className="px-5 py-3">
                <TxLink hash={p.transactionHash} />
              </td>
              <td className="px-5 py-3 whitespace-nowrap text-muted">{formatDate(p.ledgerClosedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ResolveButton({ payment }: { payment: Payment }) {
  const queryClient = useQueryClient();
  const resolve = useMutation({
    mutationFn: () => api(`/payments/${payment.id}/resolve`, { method: "POST" }),
    onSuccess: () => {
      toast("Marked as reviewed");
      return queryClient.invalidateQueries();
    },
    onError: (e) => toast(e.message, "error"),
  });
  if (payment.outcome === "ACCEPTED" || payment.resolvedAt) return null;
  return (
    <button onClick={() => resolve.mutate()} disabled={resolve.isPending} className="text-sm font-medium text-brand hover:underline disabled:opacity-55">
      Mark as reviewed
    </button>
  );
}
