"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Amount, Card, CopyButton, Empty, LoadError, Loading, PageHeader, Pagination, StatusBadge, inputClass, useDebounced } from "@/components/ui";
import { type Order, type Page, api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { buttonClass } from "@/lib/styles";

export default function OrdersPage() {
  const router = useRouter();
  const status = useSearchParams().get("status") ?? "";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim());

  const query = new URLSearchParams({ page: String(page), ...(status && { status }), ...(term && { search: term }) });
  const { data, error, refetch } = useQuery({
    queryKey: ["orders", query.toString()],
    queryFn: () => api<Page<Order>>(`/orders?${query}`),
    placeholderData: keepPreviousData,
    refetchInterval: 5000,
  });

  return (
    <>
      <title>Orders | OrderTag</title>
      <PageHeader
        title="Orders"
        action={
          <Link href="/orders/new" className={buttonClass()}>
            Create order
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-3 left-3 size-4 text-muted" aria-hidden />
          <input
            type="search"
            aria-label="Search orders"
            placeholder="Reference, customer, description or address"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className={`${inputClass} pl-9`}
          />
        </div>
        <select
          aria-label="Payment status"
          value={status}
          onChange={(e) => {
            setPage(1);
            router.replace(e.target.value ? `/orders?status=${e.target.value}` : "/orders");
          }}
          className={`${inputClass} w-auto`}
        >
          <option value="">All statuses</option>
          <option value="PENDING">Awaiting payment</option>
          <option value="PAID">Paid</option>
          <option value="EXCEPTION">Needs attention</option>
          <option value="EXPIRED">Expired</option>
        </select>
      </div>
      <Card>
        {error && !data ? (
          <LoadError error={error} retry={refetch} />
        ) : !data ? (
          <Loading />
        ) : data.items.length === 0 ? (
          term || status ? (
            <Empty title="No orders match">Try a different search or status.</Empty>
          ) : (
            <Empty title="No orders yet">Create an order to get a payment address and checkout link.</Empty>
          )
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line text-muted">
                  <tr>
                    {["Order", "Customer", "Amount", "Status", "Created", "Link"].map((h) => (
                      <th key={h} className="px-5 py-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.items.map((o) => (
                    <tr key={o.id} className="hover:bg-canvas/60">
                      <td className="max-w-64 px-5 py-3">
                        <Link href={`/orders/${o.id}`} className="font-medium hover:underline">
                          {o.orderReference}
                        </Link>
                        <p className="truncate text-muted">{o.description}</p>
                      </td>
                      <td className="max-w-48 truncate px-5 py-3">{o.customerName ?? o.customerEmail ?? <span className="text-muted">Not given</span>}</td>
                      <td className="px-5 py-3">
                        <Amount value={o.amount} asset={o.assetCode} />
                      </td>
                      <td className="px-5 py-3">
                        <StatusBadge status={o.status} />
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-muted">{formatDate(o.createdAt)}</td>
                      <td className="px-5 py-3">
                        <CopyButton value={o.checkoutUrl} label="Payment link" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination {...data} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
