"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useMerchant } from "@/components/shell";
import { Button, Card, Empty, Field, Notice, PageHeader } from "@/components/ui";
import { type Order, api } from "@/lib/api";
import { toast } from "@/lib/store";
import { buttonClass } from "@/lib/styles";

const schema = z.object({
  orderReference: z.string().trim().min(1, "Enter an order reference").max(64),
  description: z.string().trim().min(1, "Enter a description").max(500),
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,15}(\.\d{1,7})?$/, "Enter an amount with up to 7 decimal places")
    .refine((v) => /[1-9]/.test(v), "Amount must be greater than zero"),
  customerName: z.string().trim().max(120),
  customerEmail: z.union([z.literal(""), z.email("Enter a valid email address")]),
  expiry: z.string(),
});

export default function NewOrderPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: merchant } = useMerchant();
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { orderReference: "", description: "", amount: "", customerName: "", customerEmail: "", expiry: "24" },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async ({ expiry, ...values }) => {
    try {
      const order = await api<Order>("/orders", { body: { ...values, expiresInHours: expiry ? Number(expiry) : null } });
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      toast("Order created");
      router.push(`/orders/${order.id}`);
      form.reset();
    } catch (e) {
      form.setError("root", { message: (e as Error).message });
    }
  });

  return (
    <>
      <title>Create order | OrderTag</title>
      <PageHeader title="Create order" description="The order gets its own payment address and a checkout link to share." />
      <Card className="max-w-2xl">
        {merchant && !merchant.vaultContractAddress ? (
          <Empty title="Set up your vault first">
            <p>Orders need a vault to receive payments.</p>
            <Link href="/vault" className={`mt-4 ${buttonClass()}`}>
              Set up your vault
            </Link>
          </Empty>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-5 p-6">
            {errors.root && <Notice tone="danger">{errors.root.message}</Notice>}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Order reference" error={errors.orderReference?.message}>
                {(p) => <input {...p} placeholder="TICKET-1042" {...form.register("orderReference")} />}
              </Field>
              <Field label="Amount (USDC)" error={errors.amount?.message}>
                {(p) => <input {...p} inputMode="decimal" placeholder="25.00" {...form.register("amount")} />}
              </Field>
            </div>
            <Field label="Description" hint="Customers see this at checkout." error={errors.description?.message}>
              {(p) => <input {...p} placeholder="2 general admission tickets" {...form.register("description")} />}
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Customer name (optional)" error={errors.customerName?.message}>
                {(p) => <input {...p} {...form.register("customerName")} />}
              </Field>
              <Field label="Customer email (optional)" error={errors.customerEmail?.message}>
                {(p) => <input {...p} type="email" {...form.register("customerEmail")} />}
              </Field>
            </div>
            <Field label="Payment link expires">
              {(p) => (
                <select {...p} {...form.register("expiry")}>
                  <option value="1">After 1 hour</option>
                  <option value="24">After 24 hours</option>
                  <option value="168">After 7 days</option>
                  <option value="">Never</option>
                </select>
              )}
            </Field>
            <Button type="submit" busy={isSubmitting}>
              Create order
            </Button>
          </form>
        )}
      </Card>
    </>
  );
}
