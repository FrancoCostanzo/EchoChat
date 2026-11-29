import { isRunningInExpoGo } from "expo";
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { api } from "@/lib/api";

/**
 * Notificaciones push del teléfono. El backend las manda por Expo Push
 * (backend/src/services/push.service.ts, `_deliverExpo`) con las mismas reglas
 * que la web: silencios, no molestar, privacidad del contenido e idioma.
 *
 * Expo Go en Android ya no recibe push remotas (SDK 53+): hace falta un build
 * de desarrollo. En Expo Go `registerForPush` no hace nada y devuelve null.
 */

let currentToken: string | null = null;

/** ¿Corremos dentro de Expo Go? Mismo chequeo que usa expo-notifications. */
function isExpoGo(): boolean {
  return isRunningInExpoGo() || Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
}

/** El chat que el usuario está mirando: su aviso no se muestra como banner. */
let activeConversationId: string | null = null;

export function setActiveConversationForPush(id: string | null): void {
  activeConversationId = id;
}

/** `/chat/<id>` → `<id>` (la ruta que arma el backend en `data.url`). */
export function conversationIdFromUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const match = /^\/chat\/([^/?#]+)/.exec(url);
  return match ? match[1] : null;
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const url = notification.request.content.data?.url;
    const watching = !!activeConversationId && conversationIdFromUrl(url) === activeConversationId;
    return {
      shouldShowBanner: !watching,
      shouldShowList: !watching,
      shouldPlaySound: !watching,
      shouldSetBadge: true,
    };
  },
});

async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== "android") return;
  // Los ids coinciden con `channelId` en push.service.ts.
  await Notifications.setNotificationChannelAsync("messages", {
    name: "Mensajes",
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 120, 200],
    lightColor: "#5A64EA",
  });
  await Notifications.setNotificationChannelAsync("calls", {
    name: "Llamadas",
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
    lightColor: "#5A64EA",
  });
}

export type PushRegistration =
  | { status: "registered"; token: string }
  | { status: "denied" }
  | { status: "unsupported"; reason: string };

/**
 * Pide permiso, obtiene el token de Expo y lo registra en el backend. Se
 * llama en cada arranque con sesión: el token puede cambiar y el upsert del
 * backend lo reasigna sin duplicar.
 */
export async function registerForPush(): Promise<PushRegistration> {
  if (!Device.isDevice) return { status: "unsupported", reason: "simulator" };
  // Expo Go no tiene push remotas en Android y además rechaza crear canales.
  if (isExpoGo() && Platform.OS === "android") {
    return { status: "unsupported", reason: "expo-go" };
  }
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return { status: "unsupported", reason: "no-project-id" };

  await ensureAndroidChannels();

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== "granted") return { status: "denied" };

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api.post("/notifications/push/expo", {
    token,
    platform: Platform.OS === "ios" ? "ios" : "android",
    device_name: Device.deviceName ?? Device.modelName ?? null,
  });
  currentToken = token;
  return { status: "registered", token };
}

/** Al cerrar sesión: que este teléfono deje de recibir los avisos de la cuenta. */
export async function unregisterPush(): Promise<void> {
  if (!currentToken) return;
  const token = currentToken;
  currentToken = null;
  await api.post("/notifications/push/expo/unregister", { token }).catch(() => {});
  await Notifications.setBadgeCountAsync(0).catch(() => false);
}

export function setBadge(count: number): void {
  void Notifications.setBadgeCountAsync(count).catch(() => false);
}

export function sendTestPush(): Promise<unknown> {
  return api.post("/notifications/push/test");
}
