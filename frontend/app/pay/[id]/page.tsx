import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckoutView } from "@/components/checkout";
import { Loading } from "@/components/ui";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default function CheckoutPage() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-lg px-4 py-8 sm:py-14">
      <Suspense fallback={<Loading />}>
        <CheckoutView />
      </Suspense>
    </main>
  );
}
