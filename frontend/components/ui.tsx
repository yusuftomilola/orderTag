"use client";

import { Check, CircleAlert, CircleCheck, CircleDashed, Clock, Copy, ExternalLink, LoaderCircle, Undo2 } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { OrderStatus, Payment } from "@/lib/api";
import { explorerTx, formatAmount, outcomeText, shorten } from "@/lib/format";
import { toast } from "@/lib/store";
import { type ButtonVariant, buttonClass } from "@/lib/styles";

export function Button({
  variant = "primary",
  busy = false,
  className = "",
  children,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; busy?: boolean }) {
  return (
    <button type="button" {...props} disabled={props.disabled || busy} className={`${buttonClass(variant)} ${className}`}>
      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-surface ${className}`}>
      {title && (
        <header className="flex min-h-13 items-center justify-between gap-4 border-b border-line px-5 py-2">
          <h2 className="text-sm font-semibold">{title}</h2>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export const inputClass =
  "h-10 w-full rounded-md border border-line bg-surface px-3 text-sm placeholder:text-muted/70 aria-invalid:border-danger";

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string; className: string }) => ReactNode;
}) {
  const id = useId();
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children({ id, "aria-invalid": Boolean(error), "aria-describedby": note ? `${id}-note` : undefined, className: inputClass })}
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? "text-danger" : "text-muted"}`}>
          {note}
        </p>
      )}
    </div>
  );
}

export function Notice({ tone = "warn", children }: { tone?: "warn" | "danger" | "info"; children: ReactNode }) {
  const styles = { warn: "bg-warn-soft text-warn", danger: "bg-danger-soft text-danger", info: "bg-brand-soft text-brand-dark" };
  return (
    <div role={tone === "danger" ? "alert" : undefined} className={`flex gap-3 rounded-md px-4 py-3 text-sm ${styles[tone]}`}>
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 px-5 py-14 text-sm text-muted">
      <LoaderCircle className="size-4 animate-spin" aria-hidden /> {label}
    </div>
  );
}

export function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 px-5 py-12 text-center text-sm">
      <p className="text-danger">{error.message}</p>
      <Button variant="secondary" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="px-5 py-14 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-muted">{children}</div>}
    </div>
  );
}

const statusStyles: Record<OrderStatus, { label: string; className: string; icon: typeof Clock }> = {
  PENDING: { label: "Awaiting payment", className: "bg-idle-soft text-muted", icon: CircleDashed },
  PAID: { label: "Paid", className: "bg-brand-soft text-brand-dark", icon: CircleCheck },
  EXCEPTION: { label: "Needs attention", className: "bg-warn-soft text-warn", icon: CircleAlert },
  EXPIRED: { label: "Expired", className: "bg-idle-soft text-muted", icon: Clock },
};

function Badge({ icon: Icon, className, children }: { icon: typeof Clock; className: string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ${className}`}>
      <Icon className="size-3.5" aria-hidden /> {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  const { label, className, icon } = statusStyles[status];
  return (
    <Badge icon={icon} className={className}>
      {label}
    </Badge>
  );
}

export function OutcomeBadge({ payment }: { payment: Pick<Payment, "outcome" | "resolvedAt" | "refundedAt"> }) {
  const { label } = outcomeText[payment.outcome];
  if (payment.outcome === "ACCEPTED") return <Badge icon={CircleCheck} className="bg-brand-soft text-brand-dark">{label}</Badge>;
  if (payment.refundedAt) return <Badge icon={Undo2} className="bg-idle-soft text-muted">{label}, refunded</Badge>;
  if (payment.resolvedAt) return <Badge icon={Check} className="bg-idle-soft text-muted">{label}, reviewed</Badge>;
  return <Badge icon={CircleAlert} className="bg-warn-soft text-warn">{label}</Badge>;
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(value).then(
          () => toast(`${label} copied`),
          () => toast("Your browser blocked copying", "error"),
        )
      }
      aria-label={`Copy ${label.toLowerCase()}`}
      title={`Copy ${label.toLowerCase()}`}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded text-muted hover:bg-canvas hover:text-ink"
    >
      <Copy className="size-3.5" />
    </button>
  );
}

export function TxLink({ hash, full = false }: { hash: string; full?: boolean }) {
  return (
    <a
      href={explorerTx(hash)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex max-w-full items-center gap-1 font-mono text-[13px] text-brand hover:underline"
    >
      <span className={full ? "break-all" : ""}>{full ? hash : shorten(hash)}</span>
      <ExternalLink className="size-3 shrink-0" aria-label="Opens in Stellar Expert" />
    </a>
  );
}

// 33 bytes of version and contract ID fill the first 52 base32 characters.
// Everything after that depends on the order identifier.
const SHARED_LENGTH = 52;

export function PaymentAddress({ address }: { address: string }) {
  return (
    <span className="font-mono text-[13px] leading-6 break-all">
      <span className="text-muted">{address.slice(0, SHARED_LENGTH)}</span>
      <span className="rounded bg-brand-soft px-1 py-0.5 font-semibold text-brand-dark">{address.slice(SHARED_LENGTH)}</span>
    </span>
  );
}

export function Amount({ value, asset, className = "" }: { value: string; asset: string | null; className?: string }) {
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`}>
      {formatAmount(value)} <span className="text-muted">{asset ?? "units of another token"}</span>
    </span>
  );
}

export function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([term, value]) => (
        <div key={term} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[11rem_1fr] sm:gap-4">
          <dt className="text-muted">{term}</dt>
          <dd className="min-w-0">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Pagination({ page, total, pageSize, onChange }: { page: number; total: number; pageSize: number; onChange: (page: number) => void }) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-muted">
      <span>
        Page {page} of {pages}
      </span>
      <div className="flex gap-2">
        <Button variant="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Previous
        </Button>
        <Button variant="secondary" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  confirmLabel,
  busy,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open) dialog?.showModal();
    return () => dialog?.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-[28rem] max-w-[calc(100vw-2rem)] rounded-lg p-6 text-ink shadow-xl"
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {title}
      </h2>
      <div className="mt-3 text-sm">{children}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={onConfirm} busy={busy}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

/** Returns `value` once it has stopped changing. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
