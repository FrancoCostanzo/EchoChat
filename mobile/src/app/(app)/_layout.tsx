import { useLastNotificationResponse } from "expo-notifications";
import { router, Stack } from "expo-router";
import { useThemeColor } from "heroui-native";
import { useEffect, useRef, type JSX } from "react";
import { conversationIdFromUrl } from "@/lib/push";
import { useAuthStore } from "@/stores/authStore";
import { useChatStore } from "@/stores/chatStore";
import { usePushStore } from "@/stores/pushStore";

/** Zona con sesión: engancha los eventos de socket y el push mientras está montada. */
export default function AppLayout(): JSX.Element {
  const userId = useAuthStore((s) => s.user?.id);
  const attach = useChatStore((s) => s.attach);
  const reset = useChatStore((s) => s.reset);
  const registerPush = usePushStore((s) => s.register);
  const lastResponse = useLastNotificationResponse();
  const handledResponse = useRef<string | null>(null);
  const background = useThemeColor("background");

  useEffect(() => {
    if (!userId) return;
    const detach = attach(userId);
    void registerPush();
    return () => {
      detach();
      reset();
    };
  }, [userId, attach, reset, registerPush]);

  // Tocar una notificación (con la app abierta o desde cerrada) abre su chat.
  useEffect(() => {
    if (!lastResponse) return;
    const id = lastResponse.notification.request.identifier;
    if (handledResponse.current === id) return;
    handledResponse.current = id;
    const conversationId = conversationIdFromUrl(lastResponse.notification.request.content.data?.url);
    if (conversationId) router.push({ pathname: "/chat/[id]", params: { id: conversationId } });
  }, [lastResponse]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "slide_from_right",
        contentStyle: { backgroundColor: background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ animation: "fade" }} />
      <Stack.Screen name="chat/[id]" />
      <Stack.Screen name="thread/[id]" />
      <Stack.Screen name="saved" />
      <Stack.Screen name="conversation/[id]" />
      <Stack.Screen name="new-group" options={{ animation: "slide_from_bottom" }} />
      <Stack.Screen name="channels" options={{ animation: "slide_from_bottom" }} />
      <Stack.Screen name="profile" />
    </Stack>
  );
}
