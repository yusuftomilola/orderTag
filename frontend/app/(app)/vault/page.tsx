"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Amount, Button, Card, ConfirmDialog, CopyButton, Details, Empty, Field, LoadError, Loading, Notice, PageHeader, TxLink } from "@/components/ui";
import { type OtherTokens, type Vault, api } from "@/lib/api";
import { describeAmount, explorerContract, formatAmount, formatDate, shorten } from "@/lib/format";
import { openDemoWallet } from "@/lib/demo-wallet";
import { toast } from "@/lib/store";
import { WALLET_INSTALL_URL, WalletMissingError, connectOwner, connectWallet, signAndSubmit } from "@/lib/wallet";

export default function VaultPage() {
  const { data, error, refetch } = useQuery({ queryKey: ["vault"], queryFn: () => api<Vault>("/vault"), refetchInterval: 10_000 });
  return (
    <>
      <title>Vault | OrderTag</title>
      <PageHeader title="Vault" description="The Stellar contract that receives your customers' payments. Only your wallet can withdraw from it." />
      {error && !data ? (
        <LoadError error={error} retry={refetch} />
      ) : !data ? (
        <Loading />
      ) : data.address ? (
        <VaultDetails vault={data} address={data.address} owner={data.walletAddress!} />
      ) : (
        <VaultSetup />
      )}
    </>
  );
}

function WalletError({ error }: { error: Error }) {
  return (
    <Notice tone="danger">
      {error.message}{" "}
      {error instanceof WalletMissingError && (
        <a href={WALLET_INSTALL_URL} target="_blank" rel="noreferrer" className="font-semibold underline">
          Get Varial
        </a>
      )}
    </Notice>
  );
}

function VaultSetup() {
  const queryClient = useQueryClient();
  const deploy = useMutation({
    mutationFn: async (kind: "extension" | "demo") => {
      const wallet = kind === "demo" ? await openDemoWallet("merchant") : await connectWallet();
      const result = await signAndSubmit("/vault/deploy", wallet, { wallet });
      if (result.status === "PENDING") throw new Error("Stellar is taking longer than usual. Wait a minute, then reload this page.");
    },
    onSuccess: () => {
      toast("Your vault is ready");
      return queryClient.invalidateQueries();
    },
  });
  return (
    <Card title="Set up your vault" className="max-w-2xl">
      <div className="space-y-5 p-6 text-sm">
        <p>
          You deploy the vault from your own wallet, and that wallet becomes the only one that can withdraw. OrderTag never sees your
          keys.
        </p>
        <ol className="list-decimal space-y-1 pl-5 text-muted">
          <li>Install Varial (formerly Freighter) and switch it to Test Net.</li>
          <li>Fund the account with free Testnet XLM from the wallet.</li>
          <li>Connect below and approve the deployment.</li>
        </ol>
        {deploy.error && <WalletError error={deploy.error} />}
        <div className="flex flex-wrap gap-3">
          <Button busy={deploy.isPending} onClick={() => deploy.mutate("extension")}>
            {deploy.isPending ? "Waiting for wallet and network" : "Connect wallet and deploy"}
          </Button>
          <Button variant="secondary" disabled={deploy.isPending} onClick={() => deploy.mutate("demo")}>
            Use a demo wallet
          </Button>
        </div>
        <p className="text-muted">
          No wallet? A demo wallet is a throwaway Testnet key kept in this browser. If you clear the browser&apos;s data, you lose access to
          that vault.
        </p>
      </div>
    </Card>
  );
}

/** Tokens other than USDC that customers sent by mistake. Hidden when there are none. */
function MistakenTokens({ owner }: { owner: string }) {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["vault", "other-tokens"], queryFn: () => api<OtherTokens>("/vault/other-tokens"), refetchInterval: 30_000 });
  const recover = useMutation({
    mutationFn: async ({ token, amountAtomic }: OtherTokens["tokens"][number]) => {
      const wallet = await connectOwner(owner);
      return signAndSubmit("/vault/recover", wallet, { token, amountAtomic });
    },
    onSuccess: (result) => {
      toast(result.status === "SUCCESS" ? "Sent to your wallet" : "Sent. This list updates once Stellar confirms it.");
      return queryClient.invalidateQueries({ queryKey: ["vault"] });
    },
  });
  if (!data?.tokens.length) return null;
  return (
    <Card title="Other tokens received">
      <div className="space-y-4 p-5 text-sm">
        <p className="text-muted">
          {data.canRecover
            ? "Customers sent these by mistake. To return one, open its order and choose Refund sender. You can also move them to your own wallet."
            : "Customers sent these by mistake. This vault was deployed from an earlier version that can only release USDC, so they cannot be moved."}
        </p>
        {recover.error && <WalletError error={recover.error} />}
        <ul className="divide-y divide-line">
          {data.tokens.map((t) => (
            <li key={t.token} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                <span className="font-medium">{describeAmount(t.amount, t.code)}</span>{" "}
                {!t.code && <span className="font-mono text-[13px] break-all text-muted">{t.token}</span>}
              </span>
              {data.canRecover && (
                <Button variant="secondary" busy={recover.isPending && recover.variables.token === t.token} disabled={recover.isPending} onClick={() => recover.mutate(t)}>
                  Move to my wallet
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

const schema = z.object({
  to: z.string().trim().regex(/^G[A-Z2-7]{55}$/, "Enter a Stellar address that starts with G"),
  amount: z.string().trim().regex(/^\d{1,15}(\.\d{1,7})?$/, "Enter an amount with up to 7 decimal places"),
});

function VaultDetails({ vault, address, owner }: { vault: Vault; address: string; owner: string }) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<z.infer<typeof schema>>();
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { to: owner, amount: "" } });
  const { errors } = form.formState;

  const withdraw = useMutation({
    mutationFn: async (request: z.infer<typeof schema>) => {
      const wallet = await connectOwner(owner);
      return signAndSubmit("/vault/withdraw", wallet, request);
    },
    onSuccess: (result) => {
      toast(result.status === "SUCCESS" ? "Withdrawal complete" : "Withdrawal sent. It will appear here once Stellar confirms it.");
      form.reset();
      return queryClient.invalidateQueries({ queryKey: ["vault"] });
    },
    onSettled: () => setPending(undefined),
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card title="Details">
          <Details
            rows={[
              ["Available balance", <Amount key="b" value={vault.balance ?? "0.00"} asset={vault.assetCode} className="text-xl font-semibold" />],
              [
                "Vault contract",
                <span key="v" className="flex items-start gap-1">
                  <a href={explorerContract(address)} target="_blank" rel="noreferrer" className="font-mono text-[13px] break-all text-brand hover:underline">
                    {address} <ExternalLink className="inline size-3" aria-label="Opens in Stellar Expert" />
                  </a>
                  <CopyButton value={address} label="Vault address" />
                </span>,
              ],
              [
                "Authorized wallet",
                <span key="w" className="flex items-start gap-1">
                  <span className="font-mono text-[13px] break-all">{owner}</span>
                  <CopyButton value={owner} label="Wallet address" />
                </span>,
              ],
              ["Network", "Stellar Testnet"],
              ["Asset", <span key="a">USDC <span className="font-mono text-[13px] break-all text-muted">{vault.assetContractAddress}</span></span>],
            ]}
          />
          <p className="border-t border-line px-5 py-4 text-sm text-muted">
            All orders share this one balance. Order identifiers tell you what each payment was for. They do not hold funds separately.
          </p>
        </Card>
        <Card title="Withdraw">
          <form onSubmit={form.handleSubmit((values) => { withdraw.reset(); setPending(values); })} noValidate className="space-y-5 p-5">
            {withdraw.error && <WalletError error={withdraw.error} />}
            <Field label="Amount (USDC)" hint={`${formatAmount(vault.balance ?? "0.00")} available`} error={errors.amount?.message}>
              {(p) => <input {...p} inputMode="decimal" placeholder="0.00" {...form.register("amount")} />}
            </Field>
            <Field label="Send to" hint="This account needs a USDC trustline." error={errors.to?.message}>
              {(p) => <input {...p} spellCheck={false} {...form.register("to")} className={`${p.className} font-mono`} />}
            </Field>
            <Button type="submit" className="w-full">
              Review withdrawal
            </Button>
          </form>
        </Card>
      </div>
      <MistakenTokens owner={owner} />
      <Card title="Withdrawal history">
        {vault.withdrawals.length === 0 ? (
          <Empty title="No withdrawals yet" />
        ) : (
          <ul className="divide-y divide-line text-sm">
            {vault.withdrawals.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <Amount value={w.amount} asset={vault.assetCode} className="font-medium" />
                <span className="text-muted">
                  {w.isRefund ? "Refund to" : "To"} <span className="font-mono text-[13px]">{shorten(w.destinationAddress, 4)}</span>
                </span>
                <TxLink hash={w.transactionHash} />
                <span className="text-muted">{formatDate(w.ledgerClosedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <ConfirmDialog
        open={pending !== undefined}
        title="Confirm withdrawal"
        confirmLabel="Withdraw"
        busy={withdraw.isPending}
        onConfirm={() => pending && withdraw.mutate(pending)}
        onClose={() => setPending(undefined)}
      >
        <p>
          Send <strong>{formatAmount(pending?.amount ?? "0")} USDC</strong> from your vault to:
        </p>
        <p className="mt-2 rounded-md bg-canvas p-3 font-mono text-[13px] break-all">{pending?.to}</p>
        <p className="mt-3 text-muted">Your wallet will ask you to approve this. It cannot be undone.</p>
      </ConfirmDialog>
    </div>
  );
}
