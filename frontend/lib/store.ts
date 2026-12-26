import { create } from "zustand";

interface Toast {
  id: number;
  tone: "success" | "error";
  message: string;
}

interface UiState {
  walletAddress: string | null;
  setWalletAddress: (address: string | null) => void;
  toasts: Toast[];
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useUi = create<UiState>((set) => ({
  walletAddress: null,
  setWalletAddress: (walletAddress) => set({ walletAddress }),
  toasts: [],
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function toast(message: string, tone: Toast["tone"] = "success") {
  const id = nextId++;
  useUi.setState((s) => ({ toasts: [...s.toasts, { id, tone, message }] }));
  setTimeout(() => useUi.getState().dismiss(id), 6000);
}
