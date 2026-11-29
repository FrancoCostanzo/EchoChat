import { create } from "zustand";
import { registerForPush, type PushRegistration } from "@/lib/push";

/** Estado del registro de push de este teléfono, para mostrarlo en Ajustes. */
interface PushState {
  registration: PushRegistration | { status: "pending" } | { status: "error" };
  register: () => Promise<void>;
}

export const usePushStore = create<PushState>()((set) => ({
  registration: { status: "pending" },
  register: async () => {
    try {
      set({ registration: await registerForPush() });
    } catch (err) {
      console.warn("[Push] Registration failed:", (err as Error).message);
      set({ registration: { status: "error" } });
    }
  },
}));
