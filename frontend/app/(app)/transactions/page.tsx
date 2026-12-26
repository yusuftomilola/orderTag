"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PaymentsTable } from "@/components/payments-table";
import { Card, Empty, LoadError, Loading, PageHeader, Pagination } from "@/components/ui";
import { type Page, type Payment, api } from "@/lib/api";

const filters = [
  ["all", "All"],
  ["accepted", "Matched"],
  ["exceptions", "Exceptions"],
] as const;

export default function TransactionsPage() {
  const router = useRouter();
  const requested = useSearchParams().get("filter");
  const filter = filters.find(([value]) => value === requested)?.[0] ?? "all";
  const [page, setPage] = useState(1);
  const { data, error, refetch } = useQuery({
    queryKey: ["payments", filter, page],
    queryFn: () => api<Page<Payment>>(`/payments?filter=${filter}&page=${page}`),
    placeholderData: keepPreviousData,
    refetchInterval: 5000,
  });

  return (
    <>
      <title>Transactions | OrderTag</title>
      <PageHeader title="Transactions" description="Every payment to your vault, as verified on Stellar Testnet." />
      <div className="mb-4 inline-flex rounded-md border border-line bg-surface p-1" role="group" aria-label="Filter transactions">
        {filters.map(([value, label]) => (
          <button
            key={value}
            aria-pressed={filter === value}
            onClick={() => {
              setPage(1);
              router.replace(value === "all" ? "/transactions" : `/transactions?filter=${value}`);
            }}
            className={`rounded px-3 py-1.5 text-sm font-medium ${filter === value ? "bg-brand-soft text-brand-dark" : "text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <Card>
        {error && !data ? (
          <LoadError error={error} retry={refetch} />
        ) : !data ? (
          <Loading />
        ) : data.items.length === 0 ? (
          <Empty title={filter === "exceptions" ? "No exceptions" : "No transactions yet"}>
            {filter === "exceptions" ? "Every payment so far matched its order." : "Payments appear here once they are verified on Stellar."}
          </Empty>
        ) : (
          <>
            <PaymentsTable payments={data.items} />
            <Pagination {...data} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
