"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, LayoutDashboard, LogOut, ReceiptText, Settings, Vault } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ApiError, type Dashboard, type Merchant, api } from "@/lib/api";
import { toast } from "@/lib/store";
import { Logo } from "./logo";
import { LoadError, Loading } from "./ui";

const links = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/orders", label: "Orders", icon: ReceiptText },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/vault", label: "Vault", icon: Vault },
  { href: "/settings", label: "Settings", icon: Settings },
];

export const useMerchant = () => useQuery({ queryKey: ["me"], queryFn: () => api<Merchant>("/auth/me"), staleTime: 60_000 });
export const useDashboard = () =>
  useQuery({ queryKey: ["dashboard"], queryFn: () => api<Dashboard>("/dashboard"), refetchInterval: 5000 });

export function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const merchant = useMerchant();
  const signedOut = merchant.error instanceof ApiError && merchant.error.status === 401;

  useEffect(() => {
    if (signedOut) router.replace("/login");
  }, [signedOut, router]);

  if (merchant.isPending || signedOut) return <Loading />;
  if (merchant.error) return <LoadError error={merchant.error} retry={() => merchant.refetch()} />;
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <Sidebar merchant={merchant.data} />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">{children}</main>
      <PaymentAlerts />
    </div>
  );
}

function Sidebar({ merchant }: { merchant: Merchant }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();

  async function signOut() {
    try {
      await api("/auth/logout", { method: "POST" });
      queryClient.clear();
      router.replace("/login");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <aside className="flex flex-col border-b border-line bg-surface lg:sticky lg:top-0 lg:h-screen lg:border-r lg:border-b-0">
      <div className="flex items-center justify-between px-5 py-4 lg:py-6">
        <Logo className="text-brand" />
        <span className="rounded bg-idle-soft px-2 py-0.5 text-xs font-medium text-muted">Testnet</span>
      </div>
      <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col">
        {links.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium ${active ? "bg-brand-soft text-brand-dark" : "text-muted hover:bg-canvas hover:text-ink"}`}
            >
              <Icon className="size-4" aria-hidden /> {label}
            </Link>
          );
        })}
        <button onClick={signOut} className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium whitespace-nowrap text-muted hover:bg-canvas hover:text-ink lg:mt-auto">
          <LogOut className="size-4" aria-hidden /> Sign out
        </button>
      </nav>
      <div className="hidden border-t border-line px-5 py-4 text-sm lg:block">
        <p className="truncate font-medium">{merchant.businessName}</p>
        <p className="truncate text-muted">{merchant.email}</p>
      </div>
    </aside>
  );
}

/** Announces newly verified payments and exceptions on whichever page is open. */
function PaymentAlerts() {
  const { data } = useDashboard();
  const previous = useRef<Dashboard>(null);
  useEffect(() => {
    if (!data) return;
    const before = previous.current;
    previous.current = data;
    if (!before) return;
    if (data.paidOrders > before.paidOrders) toast("Payment verified. An order is now paid.");
    if (data.openExceptions > before.openExceptions) toast("A payment needs your attention.", "error");
  }, [data]);
  return null;
}
