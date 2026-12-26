import Link from "next/link";
import { Logo } from "@/components/logo";
import { PaymentAddress } from "@/components/ui";
import { buttonClass } from "@/lib/styles";

const steps = [
  ["Create an order", "OrderTag derives a payment address that belongs to that order alone. No new contract is deployed."],
  ["Share the checkout link", "Your customer connects a Stellar wallet and approves the exact USDC amount."],
  ["See it matched", "OrderTag reads the transfer from Stellar, checks asset, amount and address, then marks the order paid. A wrong payment is flagged, and refunded in one click."],
];

// A real order from the Testnet proof in the README.
const example = "WC3SZELFV3CMKEPOCWTSAQ7LXUSYHNGJWULGBKINGP75MHRAROAUHQU3R3IMESO7QPKSG";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <Logo className="text-brand" />
        <Link href="/login" className={buttonClass("secondary")}>
          Sign in
        </Link>
      </header>
      <main className="py-14 sm:py-20">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Know which order every payment is for</h1>
        <p className="mt-5 max-w-xl text-lg text-muted">
          OrderTag gives each order its own Stellar payment address, then verifies and matches incoming USDC for you.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/demo" className={buttonClass()}>
            Try the demo
          </Link>
          <Link href="/register" className={buttonClass("secondary")}>
            Create an account
          </Link>
        </div>
        <p className="mt-3 text-sm text-muted">The demo takes about two minutes and needs no wallet or sign-up.</p>

        <figure className="mt-16 rounded-lg border border-line bg-surface p-6 sm:p-8">
          <div className="text-base sm:text-lg">
            <PaymentAddress address={example} />
          </div>
          <figcaption className="mt-4 text-sm text-muted">
            One payment address from Stellar Testnet. The grey part is the merchant&apos;s vault, shared by all their orders. The
            green part identifies the order.
          </figcaption>
        </figure>

        <ol className="mt-16 grid gap-8 sm:grid-cols-3">
          {steps.map(([title, body], i) => (
            <li key={title} className="border-t-2 border-brand pt-4">
              <h2 className="font-semibold">
                {i + 1}. {title}
              </h2>
              <p className="mt-2 text-sm text-muted">{body}</p>
            </li>
          ))}
        </ol>
      </main>
      <footer className="border-t border-line py-6 text-sm text-muted">OrderTag runs on Stellar Testnet. Do not send real funds.</footer>
    </div>
  );
}
