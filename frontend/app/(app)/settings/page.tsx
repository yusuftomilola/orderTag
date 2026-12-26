"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useMerchant } from "@/components/shell";
import { Button, Card, Details, Field, Loading, PageHeader } from "@/components/ui";
import { type Merchant, api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { toast } from "@/lib/store";

const schema = z.object({ businessName: z.string().trim().min(2, "Enter your business name").max(120) });

export default function SettingsPage() {
  const { data: merchant } = useMerchant();
  return (
    <>
      <title>Settings | OrderTag</title>
      <PageHeader title="Settings" />
      {merchant ? <SettingsForm merchant={merchant} /> : <Loading />}
    </>
  );
}

function SettingsForm({ merchant }: { merchant: Merchant }) {
  const queryClient = useQueryClient();
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { businessName: merchant.businessName } });
  const { errors, isSubmitting, isDirty } = form.formState;

  const submit = form.handleSubmit(async (values) => {
    try {
      const updated = await api<Merchant>("/auth/me", { method: "PATCH", body: values });
      queryClient.setQueryData(["me"], updated);
      form.reset({ businessName: updated.businessName });
      toast("Settings saved");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  });

  return (
    <div className="max-w-2xl space-y-6">
      <Card title="Business">
        <form onSubmit={submit} noValidate className="space-y-5 p-5">
          <Field label="Business name" hint="Customers see this at checkout." error={errors.businessName?.message}>
            {(p) => <input {...p} {...form.register("businessName")} />}
          </Field>
          <Button type="submit" busy={isSubmitting} disabled={!isDirty}>
            Save changes
          </Button>
        </form>
      </Card>
      <Card title="Account">
        <Details
          rows={[
            ["Email", merchant.email],
            ["Network", "Stellar Testnet"],
            ["Member since", formatDate(merchant.createdAt)],
          ]}
        />
      </Card>
    </div>
  );
}
