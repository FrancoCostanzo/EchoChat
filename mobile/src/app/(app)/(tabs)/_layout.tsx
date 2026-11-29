import { Tabs } from "expo-router";
import { MessageCircle, Phone, Settings, Users } from "lucide-react-native";
import { useEffect, type JSX } from "react";
import { useTranslation } from "react-i18next";
import CanvasBackground from "@/components/CanvasBackground";
import FloatingTabBar from "@/components/FloatingTabBar";
import { setBadge } from "@/lib/push";
import { useChatStore } from "@/stores/chatStore";

export default function TabsLayout(): JSX.Element {
  const { t } = useTranslation();
  const unread = useChatStore((s) =>
    s.conversations.reduce((total, c) => total + (c.is_muted ? 0 : c.unread_count || 0), 0),
  );

  // El contador del ícono de la app sigue a los no leídos.
  useEffect(() => setBadge(unread), [unread]);

  return (
    <CanvasBackground>
      <Tabs
        tabBar={(props) => <FloatingTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          animation: "fade",
          sceneStyle: { backgroundColor: "transparent" },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t("tabs.chats"),
            tabBarBadge: unread || undefined,
            tabBarIcon: ({ color, size }) => <MessageCircle color={color} size={size} />,
          }}
        />
        <Tabs.Screen
          name="calls"
          options={{ title: t("tabs.calls"), tabBarIcon: ({ color, size }) => <Phone color={color} size={size} /> }}
        />
        <Tabs.Screen
          name="contacts"
          options={{ title: t("tabs.contacts"), tabBarIcon: ({ color, size }) => <Users color={color} size={size} /> }}
        />
        <Tabs.Screen
          name="settings"
          options={{ title: t("tabs.settings"), tabBarIcon: ({ color, size }) => <Settings color={color} size={size} /> }}
        />
      </Tabs>
    </CanvasBackground>
  );
}
