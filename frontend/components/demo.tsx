"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Circle, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { type Checkout, type Merchant, type Order, api } from "@/lib/api";
import { openDemoWallet } from "@/lib/demo-wallet";
import { buttonClass } from "@/lib/styles";
import { signAndSubmit } from "@/lib/wallet";
import { Logo } from "./logo";
import { Button, Loading, Notice } from "./ui";

const STORAGE_KEY = "ordertag-demo-orders";
const setupSteps = ["Create a demo shop", "Create and fund its Testnet wallet", "Deploy its vault on Stellar", "Add two orders"];

interface DemoOrders {
  merchantId: string;
  good: string;
  mistake: string;
}

const random = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

async function setUp(onStep: (step: number) => void): Promise<DemoOrders> {
  onStep(0);
  const merchant = await api<Merchant>("/auth/register", {
    body: { businessName: "Demo Tickets", email: `demo-${random()}@example.com`, password: random() },
  });
  onStep(1);
  const wallet = await openDemoWallet("merchant");
  onStep(2);
  const deployed = await signAndSubmit("/vault/deploy", wallet, { wallet });
  if (deployed.status === "PENDING") throw new Error("Stellar is taking longer than usual. Try again in a minute.");
  onStep(3);
  const order = (orderReference: string) =>
    api<Order>("/orders", { body: { orderReference, description: "2 general admission tickets", amount: "20.00" } });
  const [good, mistake] = [await order("TICKET-1"), await order("TICKET-2")];
  return { merchantId: merchant.id, good: good.id, mistake: mistake.id };
}

/** The saved demo, as long as this browser is still signed in to it. */
async function currentDemo(): Promise<DemoOrders | null> {
  const saved: DemoOrders | null = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  if (!saved) return null;
  const merchant = await api<Merchant>("/auth/me").catch(() => null);
  return merchant?.id === saved.merchantId ? saved : null;
}

/** Whether this order belongs to the demo running in this browser. */
export function useIsDemoOrder(orderId: string): boolean {
  const { data: demo } = useQuery({ queryKey: ["demo"], queryFn: currentDemo });
  return demo?.good === orderId || demo?.mistake === orderId;
}

/** Leads back to the guide from the pages of a demo order. Shows nothing for any other order. */
export function DemoLink({ orderId }: { orderId: string }) {
  if (!useIsDemoOrder(orderId)) return null;
  return (
    <Link href="/demo" className="mb-5 flex items-center justify-between rounded-md bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark">
      Part of your demo <span className="underline">Back to the guide</span>
    </Link>
  );
}

export function DemoView() {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const { data: demo, isPending } = useQuery({ queryKey: ["demo"], queryFn: currentDemo });
  const start = useMutation({
    mutationFn: () => setUp(setStep),
    onSuccess: (orders) => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(orders));
      queryClient.clear();
      queryClient.setQueryData(["demo"], orders);
    },
  });

  return (
    <main className="mx-auto min-h-screen w-full max-w-2xl px-4 py-10 sm:py-14">
      <Link href="/" className="inline-block text-brand">
        <Logo />
      </Link>
      <h1 className="mt-10 text-3xl font-semibold tracking-tight">Try OrderTag in about two minutes</h1>
      <p className="mt-3 text-muted">
        No wallet extension and no sign-up. You play both sides: the shop, and its customer. Every payment is a real transaction on Stellar
        Testnet, made with free test money.
      </p>
      {isPending ? (
        <Loading />
      ) : demo ? (
        <Guide demo={demo} onRestart={() => start.mutate()} restarting={start.isPending} error={start.error} />
      ) : (
        <section className="mt-8 rounded-lg border border-line bg-surface p-6">
          <h2 className="font-semibold">Set up a demo shop</h2>
          <ol className="mt-4 space-y-3 text-sm">
            {setupSteps.map((label, i) => {
              const active = start.isPending && step === i;
              const done = start.isPending && step > i;
              const Icon = done ? Check : active ? LoaderCircle : Circle;
              return (
                <li key={label} className={`flex items-center gap-3 ${done || active ? "" : "text-muted"}`} aria-current={active ? "step" : undefined}>
                  <Icon className={`size-4 shrink-0 ${done || active ? "text-brand" : ""} ${active ? "animate-spin" : ""}`} aria-hidden /> {label}
                </li>
              );
            })}
          </ol>
          {start.error && (
            <div className="mt-5">
              <Notice tone="danger">{start.error.message}</Notice>
            </div>
          )}
          <Button className="mt-6" busy={start.isPending} onClick={() => start.mutate()}>
            {start.isPending ? "Setting up, about 20 seconds" : "Start the demo"}
          </Button>
          <p className="mt-4 text-sm text-muted">
            The demo wallets are created in this browser and their keys never leave it. They work on Testnet only. If you are signed in to
            OrderTag here, starting the demo signs you out.
          </p>
        </section>
      )}
    </main>
  );
}

function Guide({ demo, onRestart, restarting, error }: { demo: DemoOrders; onRestart: () => void; restarting: boolean; error: Error | null }) {
  const useOrder = (id: string) =>
    useQuery({ queryKey: ["checkout", id], queryFn: () => api<Checkout>(`/checkout/${id}`), refetchInterval: 3000 }).data;
  const good = useOrder(demo.good);
  const mistake = useOrder(demo.mistake);
  const wrongPaid = Boolean(mistake?.payment);
  const refunded = Boolean(mistake?.payment?.refundTransactionHash) || mistake?.status === "PAID";
  const steps = [
    {
      done: good?.status === "PAID",
      title: "Pay an order as the customer",
      body: "Open the checkout, choose Use a demo wallet, then pay 20 USDC. It turns to Payment confirmed once Stellar has it.",
      href: `/pay/${demo.good}`,
      label: "Open checkout for TICKET-1",
    },
    {
      done: good?.status === "PAID",
      title: "See it matched for the shop",
      body: "The order is marked Paid by itself, with the transaction on Stellar to prove it.",
      href: `/orders/${demo.good}`,
      label: "Open TICKET-1 as the shop",
    },
    {
      done: wrongPaid,
      title: "Now pay wrongly, on purpose",
      body: "In this second checkout, connect the demo wallet and choose one of the mistakes under Make a mistake on purpose.",
      href: `/pay/${demo.mistake}`,
      label: "Open checkout for TICKET-2",
    },
    {
      done: refunded,
      title: "Refund it",
      body: "OrderTag knows which order it was for, says what is wrong, and does not mark it paid. Choose Refund sender to return it.",
      href: `/orders/${demo.mistake}`,
      label: "Open TICKET-2 as the shop",
    },
  ];
  return (
    <>
      <ol className="mt-8 divide-y divide-line rounded-lg border border-line bg-surface">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-4 p-5">
            <span
              className={`flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${s.done ? "bg-brand text-white" : "bg-idle-soft text-muted"}`}
            >
              {s.done ? <Check className="size-4" aria-label="Done" /> : i + 1}
            </span>
            <div className="min-w-0">
              <h2 className="font-semibold">{s.title}</h2>
              <p className="mt-1 text-sm text-muted">{s.body}</p>
              <Link href={s.href} className={`mt-3 ${buttonClass("secondary")}`}>
                {s.label}
              </Link>
            </div>
          </li>
        ))}
      </ol>
      {error && (
        <div className="mt-5">
          <Notice tone="danger">{error.message}</Notice>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href="/dashboard" className={buttonClass()}>
          Open the shop&apos;s dashboard
        </Link>
        <Button variant="secondary" busy={restarting} onClick={onRestart}>
          Start again with a new shop
        </Button>
      </div>
    </>
  );
}
