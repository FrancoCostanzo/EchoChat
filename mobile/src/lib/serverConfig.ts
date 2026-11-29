import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * URL del servidor EchoChat contra el que habla la app.
 *
 * Igual que en el escritorio (frontend/src/lib/runtimeConfig.ts): el binario es
 * el mismo para todas las organizaciones y cada una apunta al suyo, así que se
 * elige en runtime. En el teléfono, además, `localhost` es el propio teléfono:
 * en desarrollo hay que usar la IP de la PC en la red local.
 *
 * Se carga una vez al arrancar (`loadServerUrl`) y después se lee síncrono,
 * porque `api.ts` la necesita en cada request.
 */
const SERVER_KEY = "echochat_server_url";

let cached = "";

export async function loadServerUrl(): Promise<string> {
  cached = (await AsyncStorage.getItem(SERVER_KEY)) ?? "";
  return cached;
}

export function getServerUrl(): string {
  return cached;
}

/** Normaliza lo que escribe el usuario: agrega http:// si falta y saca la barra final. */
export function normalizeServerUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
}

export async function setServerUrl(url: string): Promise<void> {
  cached = url;
  await AsyncStorage.setItem(SERVER_KEY, url);
}

export async function clearServerUrl(): Promise<void> {
  cached = "";
  await AsyncStorage.removeItem(SERVER_KEY);
}
