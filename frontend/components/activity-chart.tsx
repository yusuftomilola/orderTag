"use client";

import { useState } from "react";
import type { Dashboard } from "@/lib/api";
import { formatAmount } from "@/lib/format";

const day = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const label = (date: string) => day.format(new Date(`${date}T00:00:00Z`));

/** Daily collected amount for the last 14 days (UTC). */
export function ActivityChart({ data, asset }: { data: Dashboard["activity"]; asset: string }) {
  const [active, setActive] = useState<number>();
  // Floats are fine here: they only set bar heights.
  const max = Math.max(...data.map((d) => Number(d.amount)));
  const peak = data.findIndex((d) => Number(d.amount) === max);
  const shown = data[active ?? peak];

  return (
    <div className="p-5">
      <p className="text-sm" aria-live="polite">
        <span className="font-semibold tabular-nums">
          {formatAmount(shown.amount)} {asset}
        </span>{" "}
        <span className="text-muted">
          from {shown.count} {shown.count === 1 ? "payment" : "payments"} on {label(shown.date)}
          {active === undefined && ", the highest day"}
        </span>
      </p>
      <div className="mt-4 flex h-36 border-b border-line" aria-hidden onMouseLeave={() => setActive(undefined)}>
        {data.map((d, i) => (
          <div key={d.date} className="flex flex-1 items-end justify-center" onMouseEnter={() => setActive(i)}>
            <div
              className={`w-3/5 max-w-6 rounded-t ${active === undefined || active === i ? "bg-brand" : "bg-brand/35"}`}
              style={{ height: Number(d.amount) ? `max(3px, ${(Number(d.amount) / max) * 100}%)` : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted" aria-hidden>
        <span>{label(data[0].date)}</span>
        <span>{label(data[data.length - 1].date)} (UTC)</span>
      </div>
      <table className="sr-only">
        <caption>Collected per day</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <th scope="row">{label(d.date)}</th>
              <td>
                {d.amount} {asset}
              </td>
              <td>{d.count} payments</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
