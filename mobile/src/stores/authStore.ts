import { Platform } from "react-native";
import { create } from "zustand";
import type { AuthenticatedUser, AwayStateRequest, UpdateProfileRequest } from "@shared/types/user";
import type { UploadFile } from "@/lib/api";
import { api, ApiError } from "@/lib/api";
import { authApi, usersApi } from "@/lib/endpoints";
import { unregisterPush } from "@/lib/push";
import { loadServerUrl } from "@/lib/serverConfig";
import { connectSocket, disconnectSocket } from "@/lib/socket";
import { clearStoredToken, getStoredToken, setStoredToken } from "@/lib/tokenStorage";

/**
 * Versión móvil de frontend/src/stores/authStore.ts. La diferencia principal es
 * que el arranque es asíncrono (servidor y token vienen de almacenamiento
 * asíncrono) y que la sesión se registra como `device_type: 'mobile'`.
 */
type BootState = "booting" | "ready";

interface AuthState {
  boot: BootState;
  hasServer: boolean;
  user: AuthenticatedUser | null;
  token: string | null;
  /** temp_token mientras se espera el código TOTP. */
  pending2fa: string | null;

  init: () => Promise<void>;
  serverChanged: () => void;
  login: (username: string, password: string) => Promise<{ requires2fa: boolean }>;
  verify2fa: (code: string) => Promise<void>;
  cancelPending2fa: () => void;
  logout: () => Promise<void>;
  /** Cambia la presencia propia (en línea, ausente, ocupado…). Optimista. */
  setPresence: (presence: string) => Promise<void>;
  /** Activa el estado de ausencia con mensaje, vencimiento opcional y auto-respuesta. */
  setAway: (data: AwayStateRequest) => Promise<void>;
  /** Quita el estado de ausencia y vuelve a en línea. */
  clearAway: () => Promise<void>;
  /** Aplica un parche parcial al usuario autenticado (p. ej. desde socket). */
  updateUser: (patch: Partial<AuthenticatedUser>) => void;
  /** Guarda cambios del perfil (nombre, puesto, mensaje de estado…). */
  updateProfile: (data: UpdateProfileRequest) => Promise<void>;
  /** Sube una foto de perfil nueva. */
  uploadAvatar: (file: UploadFile) => Promise<void>;
}

const DEVICE_NAME = `EchoChat ${Platform.OS === "ios" ? "iOS" : "Android"}`;

export const useAuthStore = create<AuthState>()((set, get) => {
  async function startSession(token: string, user: AuthenticatedUser): Promise<void> {
    await setStoredToken(token);
    api.setToken(token);
    connectSocket(token);
    set({ user, token, pending2fa: null });
  }

  async function clearSession(): Promise<void> {
    disconnectSocket();
    api.clearToken();
    await clearStoredToken();
    set({ user: null, token: null, pending2fa: null });
  }

  return {
    boot: "booting",
    hasServer: false,
    user: null,
    token: null,
    pending2fa: null,

    init: async () => {
      const server = await loadServerUrl();
      const token = server ? await getStoredToken() : null;
      if (!server || !token) {
        set({ boot: "ready", hasServer: !!server });
        return;
      }
      api.setToken(token);
      try {
        const { data } = await authApi.me();
        connectSocket(token);
        set({ boot: "ready", hasServer: true, user: data, token });
      } catch (err) {
        // Sin red no se desloguea: sólo un 401/403 invalida la sesión guardada.
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          await clearSession();
        }
        set({ boot: "ready", hasServer: true });
      }
    },

    serverChanged: () => set({ hasServer: true }),

    login: async (username, password) => {
      const { data } = await authApi.login({
        username,
        password,
        device_name: DEVICE_NAME,
        device_type: "mobile",
      });
      if ("requires_2fa" in data) {
        set({ pending2fa: data.temp_token });
        return { requires2fa: true };
      }
      await startSession(data.token, data.user);
      return { requires2fa: false };
    },

    verify2fa: async (code) => {
      const tempToken = get().pending2fa;
      if (!tempToken) throw new Error("No pending 2FA challenge");
      const { data } = await authApi.verify2faChallenge({
        temp_token: tempToken,
        code,
        device_name: DEVICE_NAME,
        device_type: "mobile",
      });
      await startSession(data.token, data.user);
    },

    cancelPending2fa: () => set({ pending2fa: null }),

    logout: async () => {
      // Primero el token del teléfono: después ya no hay sesión para darlo de baja.
      await unregisterPush();
      try {
        await authApi.logout();
      } catch {
        // Si el servidor no responde igual se cierra la sesión local.
      }
      await clearSession();
    },

    updateProfile: async (data) => {
      const before = get().user;
      if (!before) return;
      const { data: updated } = await usersApi.updateProfile(data);
      set({ user: { ...before, ...updated } });
    },

    uploadAvatar: async (file) => {
      const before = get().user;
      if (!before) return;
      const { data: updated } = await usersApi.uploadAvatar(file);
      set({ user: { ...before, ...updated } });
    },

    setPresence: async (presence) => {
      const before = get().user;
      if (!before) return;
      set({ user: { ...before, presence, preferred_presence: presence } });
      try {
        const { data: updated } = await usersApi.updatePresence(presence);
        set((s) => (s.user ? { user: { ...s.user, ...updated } } : s));
      } catch (err) {
        set({ user: before });
        throw err;
      }
    },

    setAway: async (data) => {
      const before = get().user;
      if (!before) return;
      const { data: updated } = await usersApi.setAway(data);
      set({ user: { ...before, ...updated } });
    },

    clearAway: async () => {
      const before = get().user;
      if (!before) return;
      const { data: updated } = await usersApi.clearAway();
      set({ user: { ...before, ...updated } });
    },

    updateUser: (patch) =>
      set((s) => (s.user ? { user: { ...s.user, ...patch } } : s)),
  };
});
