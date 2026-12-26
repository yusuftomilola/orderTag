"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useState } from "react";
import { ApiError } from "@/lib/api";
import { useUi } from "@/lib/store";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Retrying cannot fix a rejected request, only a failed connection.
            retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
          },
        },
      }),
  );
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toasts />
    </QueryClientProvider>
  );
}

function Toasts() {
  const { toasts, dismiss } = useUi();
  return (
    <div aria-live="polite" className="no-print fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} className="flex items-start gap-3 rounded-lg bg-ink px-4 py-3 text-sm text-white shadow-lg">
          {t.tone === "success" ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
          <p className="flex-1">{t.message}</p>
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
