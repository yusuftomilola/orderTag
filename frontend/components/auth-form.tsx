"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { type Merchant, api } from "@/lib/api";
import { Logo } from "./logo";
import { Button, Field, Notice } from "./ui";

const login = z.object({
  businessName: z.string(),
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});
const register = login.extend({
  businessName: z.string().trim().min(2, "Enter your business name").max(120),
  password: z.string().min(10, "Use at least 10 characters").max(200),
});

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const registering = mode === "register";
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const form = useForm({
    resolver: zodResolver(registering ? register : login),
    defaultValues: { businessName: "", email: "", password: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async ({ businessName, ...credentials }) => {
    setError(undefined);
    try {
      const merchant = await api<Merchant>(`/auth/${mode}`, { body: registering ? { businessName, ...credentials } : credentials });
      queryClient.clear();
      queryClient.setQueryData(["me"], merchant);
      router.push(merchant.vaultContractAddress ? "/dashboard" : "/vault");
      form.reset();
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-4 py-12">
      <Link href="/" className="mb-10 self-start text-brand">
        <Logo />
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">{registering ? "Create your account" : "Sign in"}</h1>
      <form onSubmit={submit} noValidate className="mt-6 space-y-5">
        {error && <Notice tone="danger">{error}</Notice>}
        {registering && (
          <Field label="Business name" hint="Customers see this at checkout." error={errors.businessName?.message}>
            {(p) => <input {...p} autoComplete="organization" {...form.register("businessName")} />}
          </Field>
        )}
        <Field label="Email" error={errors.email?.message}>
          {(p) => <input {...p} type="email" autoComplete="email" {...form.register("email")} />}
        </Field>
        <Field label="Password" hint={registering ? "At least 10 characters." : undefined} error={errors.password?.message}>
          {(p) => <input {...p} type="password" autoComplete={registering ? "new-password" : "current-password"} {...form.register("password")} />}
        </Field>
        <Button type="submit" busy={isSubmitting} className="w-full">
          {registering ? "Create account" : "Sign in"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted">
        {registering ? "Already have an account? " : "New to OrderTag? "}
        <Link href={registering ? "/login" : "/register"} className="font-medium text-brand hover:underline">
          {registering ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </main>
  );
}
