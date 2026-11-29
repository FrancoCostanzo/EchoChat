import * as SecureStore from "expo-secure-store";

/**
 * El JWT de sesión va al llavero del sistema (Keychain en iOS, Keystore en
 * Android) vía expo-secure-store, no a AsyncStorage, que es un archivo en claro.
 * A diferencia de la web, acá la API es asíncrona: el arranque espera a
 * `getStoredToken()` con el splash todavía visible, así que no hay parpadeo.
 */
const TOKEN_KEY = "echochat_token";

export function getStoredToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export function setStoredToken(token: string): Promise<void> {
  return SecureStore.setItemAsync(TOKEN_KEY, token);
}

export function clearStoredToken(): Promise<void> {
  return SecureStore.deleteItemAsync(TOKEN_KEY);
}
