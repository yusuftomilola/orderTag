"use client";

import Link from "next/link";
import { ActivityChart } from "@/components/activity-chart";
import { PaymentsTable } from "@/components/payments-table";
import { useDashboard, useMerchant } from "@/components/shell";
import { Card, Empty, LoadError, Loading, Notice, PageHeader } from "@/components/ui";
import { formatAmount } from "@/lib/format";
import { buttonClass } from "@/lib/styles";

export default function DashboardPage() {
  const { data, error, refetch } = useDashboard();
  const { data: merchant } = useMerchant();
  if (error && !data) return <LoadError error={error} retry={refetch} />;
  if (!data) return <Loading />;

  const stats = [
    ["Total orders", data.totalOrders, "/orders"],
    ["Paid", data.paidOrders, "/orders?status=PAID"],
    ["Awaiting payment", data.pendingOrders, "/orders?status=PENDING"],
    ["Exceptions to review", data.openExceptions, "/transactions?filter=exceptions"],
  ] as const;

  return (
    <>
      <title>Overview | OrderTag</title>
      <PageHeader
        title="Overview"
        action={
          <Link href="/orders/new" className={buttonClass()}>
            Create order
          </Link>
        }
      />
      <div className="space-y-6">
        {merchant && !merchant.vaultContractAddress && (
          <Notice>
            You need a vault before you can take payments.{" "}
            <Link href="/vault" className="font-semibold underline">
              Set up your vault
            </Link>
          </Notice>
        )}
        {data.sync.gap && (
          <Notice tone="danger">
            OrderTag was offline too long to read ledgers {data.sync.gap.from} to {data.sync.gap.to}. Payments made then may be
            missing here. Compare your vault balance with your orders.
          </Notice>
        )}
        <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <section className="rounded-lg bg-brand p-6 text-white">
            <h2 className="text-sm text-white/80">Total collected</h2>
            <p className="mt-2 text-4xl font-semibold tracking-tight tabular-nums">
              {formatAmount(data.collected)} <span className="text-xl font-medium text-white/80">{data.assetCode}</span>
            </p>
            <p className="mt-6 text-sm text-white/80">From payments verified on Stellar Testnet. Withdrawals are not deducted.</p>
          </section>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
            {stats.map(([label, value, href]) => (
              <Link key={label} href={href} className="bg-surface p-4 hover:bg-canvas">
                <p className="text-sm text-muted">{label}</p>
                <p className="mt-1 text-2xl font-semibold">{value}</p>
              </Link>
            ))}
          </div>
        </div>
        <Card title="Collected in the last 14 days">
          {data.activity.some((d) => d.count > 0) ? (
            <ActivityChart data={data.activity} asset={data.assetCode} />
          ) : (
            <Empty title="No payments in this period" />
          )}
        </Card>
        <Card
          title="Recent transactions"
          action={
            <Link href="/transactions" className="text-sm font-medium text-brand hover:underline">
              View all
            </Link>
          }
        >
          {data.recentPayments.length ? (
            <PaymentsTable payments={data.recentPayments} />
          ) : (
            <Empty title="No transactions yet">Payments appear here once they are verified on Stellar.</Empty>
          )}
        </Card>
        <p className="text-sm text-muted">
          {data.sync.lastLedger ? `Checked up to ledger ${data.sync.lastLedger}.` : "Waiting for the first ledger check."}
        </p>
      </div>
    </>
  );
}
