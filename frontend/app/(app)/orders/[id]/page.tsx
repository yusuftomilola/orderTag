"use client";

import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DemoLink } from "@/components/demo";
import { ResolveButton } from "@/components/payments-table";
import { Refund } from "@/components/refund-button";
import { QrCode } from "@/components/qr-code";
import { Amount, Card, CopyButton, Details, Empty, LoadError, Loading, Notice, OutcomeBadge, PageHeader, PaymentAddress, StatusBadge, TxLink } from "@/components/ui";
import { type Order, type Payment, api } from "@/lib/api";
import { describeAmount, formatDate, outcomeText, shorten } from "@/lib/format";
import { buttonClass } from "@/lib/styles";

export default function OrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data: order, error, refetch } = useQuery({
    queryKey: ["orders", id],
    queryFn: () => api<Order & { payments: Payment[] }>(`/orders/${id}`),
    refetchInterval: 4000,
  });
  if (error && !order) return <LoadError error={error} retry={refetch} />;
  if (!order) return <Loading />;

  return (
    <>
      <title>{`${order.orderReference} | OrderTag`}</title>
      <DemoLink orderId={id} />
      <Link href="/orders" className="text-sm text-muted hover:underline">
        Orders
      </Link>
      <PageHeader title={order.orderReference} description={order.description} action={<StatusBadge status={order.status} />} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          {order.status === "EXCEPTION" && (
            <Notice>
              A payment reached this order but was not accepted, so the order is not paid. See the reason below. If the link has not
              expired, the customer can still pay the correct amount. You can refund the wrong payment below.
            </Notice>
          )}
          <Card title="Payments">
            {order.payments.length === 0 ? (
              <Empty title="No payments yet">This page updates once a payment is verified on Stellar.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {order.payments.map((p) => (
                  <li key={p.id} className="space-y-2 px-5 py-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <OutcomeBadge payment={p} />
                      <Amount value={p.amount} asset={p.assetCode} className="font-semibold" />
                    </div>
                    {p.expected && (p.outcome === "WRONG_ASSET" || p.outcome === "WRONG_AMOUNT") && (
                      <p className="font-medium">
                        Received {describeAmount(p.amount, p.assetCode)}, expected {describeAmount(p.expected.amount, p.expected.assetCode)}
                      </p>
                    )}
                    <p className="text-muted">{outcomeText[p.outcome].detail}</p>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
                      <TxLink hash={p.transactionHash} />
                      <span>
                        From <span className="font-mono text-[13px]">{shorten(p.senderAddress, 4)}</span>
                      </span>
                      <span>Ledger {p.ledgerSequence}</span>
                      <span>{formatDate(p.ledgerClosedAt)}</span>
                      <Refund payment={p} />
                      <ResolveButton payment={p} />
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Order details">
            <Details
              rows={[
                ["Amount due", <Amount key="a" value={order.amount} asset={order.assetCode} className="font-semibold" />],
                ["Customer", [order.customerName, order.customerEmail].filter(Boolean).join(", ") || "Not given"],
                ["Created", formatDate(order.createdAt)],
                ["Expires", order.expiresAt ? formatDate(order.expiresAt) : "Never"],
                ...(order.paidAt ? [["Paid", formatDate(order.paidAt)] as [string, string]] : []),
                [
                  "Payment address",
                  <span key="p" className="flex items-start gap-2">
                    <PaymentAddress address={order.paymentAddress} />
                    <CopyButton value={order.paymentAddress} label="Payment address" />
                  </span>,
                ],
                ["Order identifier", <span key="m" className="font-mono text-[13px]">{order.muxedId}</span>],
              ]}
            />
          </Card>
        </div>
        <Card title="Checkout link">
          <div className="space-y-4 p-5">
            <QrCode value={order.checkoutUrl} />
            <div className="flex items-center gap-2 rounded-md bg-canvas py-1 pr-1 pl-3">
              <span className="min-w-0 flex-1 truncate text-sm">{order.checkoutUrl}</span>
              <CopyButton value={order.checkoutUrl} label="Payment link" />
            </div>
            <a href={order.checkoutUrl} target="_blank" rel="noreferrer" className={`w-full ${buttonClass("secondary")}`}>
              Open checkout <ExternalLink className="size-4" aria-hidden />
            </a>
          </div>
        </Card>
      </div>
    </>
  );
}
