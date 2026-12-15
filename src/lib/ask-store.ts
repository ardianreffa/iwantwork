import { create } from "zustand";

/** Open / close "Ask iwantwork" from anywhere (header button, Cmd+K, Today page). */
export const useAsk = create<{ open: boolean; pending: string | null; show: (q?: string) => void; hide: () => void; toggle: () => void; take: () => string | null }>()(
  (set, get) => ({
    open: false,
    pending: null,
    show: (q) => set({ open: true, pending: q ?? null }),
    hide: () => set({ open: false }),
    toggle: () => set((s) => ({ open: !s.open })),
    take: () => {
      const q = get().pending;
      if (q) set({ pending: null });
      return q;
    },
  }),
);
