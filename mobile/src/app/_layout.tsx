import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider, useThemeColor } from "heroui-native";
import { useEffect, useState, type JSX } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useUniwind } from "uniwind";
import { APP_FONTS } from "@/lib/fonts";
import { useAuthStore } from "@/stores/authStore";
import { usePrefsStore } from "@/stores/prefsStore";

import "../global.css";
import "@/lib/i18n";

void SplashScreen.preventAutoHideAsync();

/** Las fuentes vienen del CDN: sin red no se bloquea el arranque más que esto. */
const FONT_TIMEOUT_MS = 4000;

export default function RootLayout(): JSX.Element {
  const boot = useAuthStore((s) => s.boot);
  const hasServer = useAuthStore((s) => s.hasServer);
  const user = useAuthStore((s) => s.user);
  const init = useAuthStore((s) => s.init);
  const loadPrefs = usePrefsStore((s) => s.load);
  const { theme } = useUniwind();
  const background = useThemeColor("background");

  const [fontsLoaded, fontError] = useFonts(APP_FONTS);
  const [fontTimeout, setFontTimeout] = useState(false);
  const fontsReady = fontsLoaded || !!fontError || fontTimeout;

  useEffect(() => {
    void loadPrefs();
    void init();
    const timer = setTimeout(() => setFontTimeout(true), FONT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [init, loadPrefs]);

  const ready = boot === "ready" && fontsReady;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: background }}>
      <HeroUINativeProvider config={{ devInfo: { stylingPrinciples: false } }}>
        <StatusBar style={theme === "light" ? "dark" : "light"} />
        {ready && (
          <Stack screenOptions={{ headerShown: false, animation: "fade", contentStyle: { backgroundColor: background } }}>
            {/* Sin sesión, la primera pantalla disponible es login (si ya hay
                servidor) o la de elegir servidor. */}
            <Stack.Protected guard={!user && hasServer}>
              <Stack.Screen name="login" />
            </Stack.Protected>
            <Stack.Protected guard={!user}>
              <Stack.Screen name="server" />
            </Stack.Protected>
            <Stack.Protected guard={!!user}>
              <Stack.Screen name="(app)" />
            </Stack.Protected>
          </Stack>
        )}
      </HeroUINativeProvider>
    </GestureHandlerRootView>
  );
}
