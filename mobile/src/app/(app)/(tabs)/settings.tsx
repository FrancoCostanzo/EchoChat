import { router } from "expo-router";
import { Button, Typography, useThemeColor } from "heroui-native";
import { Check, ChevronRight } from "lucide-react-native";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, View } from "react-native";
import CanvasPanel from "@/components/CanvasPanel";
import ConversationAvatar from "@/components/ConversationAvatar";
import { useTabBarSpace } from "@/components/FloatingTabBar";
import ScreenHeader from "@/components/ScreenHeader";
import SegmentedControl from "@/components/SegmentedControl";
import { haptics } from "@/lib/haptics";
import { sendTestPush } from "@/lib/push";
import type { AppLanguage } from "@/lib/i18n";
import { getServerUrl } from "@/lib/serverConfig";
import { useAuthStore } from "@/stores/authStore";
import { usePrefsStore, type ThemePref } from "@/stores/prefsStore";
import { usePushStore } from "@/stores/pushStore";

function Section({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <View className="gap-2">
      <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-1">
        {title}
      </Typography>
      {children}
    </View>
  );
}

/** Los mismos estados que acepta el backend (auth.dto.ts) y ofrece la web. */
const PRESENCES = [
  { value: "online", dot: "bg-energy" },
  { value: "away", dot: "bg-warning" },
  { value: "busy", dot: "bg-danger" },
  { value: "dnd", dot: "bg-danger" },
  { value: "offline", dot: "bg-muted" },
];

export default function SettingsScreen(): JSX.Element {
  const { t } = useTranslation();
  const tabSpace = useTabBarSpace();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const theme = usePrefsStore((s) => s.theme);
  const setTheme = usePrefsStore((s) => s.setTheme);
  const language = usePrefsStore((s) => s.language);
  const setLanguage = usePrefsStore((s) => s.setLanguage);

  const setPresence = useAuthStore((s) => s.setPresence);
  const accent = useThemeColor("accent");
  const [presenceError, setPresenceError] = useState(false);
  const push = usePushStore((s) => s.registration);
  const retryPush = usePushStore((s) => s.register);
  const [testState, setTestState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const pushText =
    push.status === "registered"
      ? t("settings.pushOn")
      : push.status === "denied"
        ? t("settings.pushDenied")
        : push.status === "unsupported"
          ? t(`settings.pushUnsupported.${push.reason}`, { defaultValue: t("settings.pushUnavailable") })
          : push.status === "error"
            ? t("settings.pushError")
            : t("settings.pushPending");

  const sendTest = async () => {
    setTestState("sending");
    try {
      await sendTestPush();
      setTestState("sent");
    } catch {
      setTestState("error");
    }
  };

  const mutedColor = useThemeColor("muted");
  const name = user?.display_name || user?.username || "";

  return (
    <View className="flex-1">
      <ScreenHeader title={t("tabs.settings")} />
      <ScrollView contentContainerClassName="px-4 gap-6" contentContainerStyle={{ paddingBottom: tabSpace }}>
        {/* Pressable común y no AnimatedPressable: un Avatar de HeroUI dentro de un componente
            de Reanimated rompe al desmontarse ("Failed to find shadow node for a ref"). */}
        <Pressable
          onPress={() => {
            haptics.tap();
            router.push("/profile");
          }}
          accessibilityRole="button"
          accessibilityLabel={t("profile.edit")}
          className="active:opacity-80"
        >
          <CanvasPanel className="flex-row items-center gap-4 p-4">
            <ConversationAvatar name={name} url={user?.avatar_url ?? null} size="lg" presence={user?.presence} />
            <View className="flex-1 gap-0.5">
              <Typography className="font-display tracking-tight text-xl text-foreground" truncate>
                {name}
              </Typography>
              <Typography type="body-sm" color="muted" truncate>
                {user?.presence_message || `@${user?.username}${user?.job_title ? ` · ${user.job_title}` : ""}`}
              </Typography>
            </View>
            <ChevronRight size={20} color={mutedColor} />
          </CanvasPanel>
        </Pressable>

        <Section title={t("settings.presence")}>
          <CanvasPanel clip className="py-1">
            {PRESENCES.map((p) => {
              const active = (user?.presence ?? "online") === p.value;
              return (
                <Pressable
                  key={p.value}
                  onPress={() => {
                    if (active) return;
                    haptics.tap();
                    setPresenceError(false);
                    setPresence(p.value).catch(() => setPresenceError(true));
                  }}
                  className="flex-row items-center gap-3 px-4 py-3 active:bg-surface-secondary"
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                >
                  <View className={`w-3 h-3 rounded-full ${p.dot}`} />
                  <Typography weight={active ? "semibold" : "medium"} className="flex-1 text-foreground">
                    {t(`settings.presenceOptions.${p.value}`)}
                  </Typography>
                  {active && <Check size={18} color={accent} />}
                </Pressable>
              );
            })}
          </CanvasPanel>
          {presenceError && (
            <Typography type="body-sm" className="text-danger px-1">
              {t("chat.actionError")}
            </Typography>
          )}
        </Section>

        <Section title={t("settings.notifications")}>
          <CanvasPanel className="gap-3 p-4">
            <View className="flex-row items-center gap-3">
              <View className={`w-3 h-3 rounded-full ${push.status === "registered" ? "bg-energy" : push.status === "pending" ? "bg-muted" : "bg-warning"}`} />
              <Typography className="flex-1 text-foreground">{pushText}</Typography>
            </View>
            {push.status === "registered" ? (
              <Button variant="secondary" size="sm" onPress={sendTest} isDisabled={testState === "sending"}>
                {testState === "sent" ? t("settings.pushTestSent") : testState === "error" ? t("settings.pushTestError") : t("settings.pushTest")}
              </Button>
            ) : push.status === "denied" || push.status === "error" ? (
              <Button variant="secondary" size="sm" onPress={() => void retryPush()}>
                {t("common.retry")}
              </Button>
            ) : null}
          </CanvasPanel>
        </Section>

        <Section title={t("settings.appearance")}>
          <SegmentedControl<ThemePref>
            value={theme}
            onChange={setTheme}
            options={[
              { value: "system", label: t("settings.themeSystem") },
              { value: "light", label: t("settings.themeLight") },
              { value: "dark", label: t("settings.themeDark") },
            ]}
          />
        </Section>

        <Section title={t("settings.language")}>
          <SegmentedControl<AppLanguage>
            value={language}
            onChange={setLanguage}
            options={[
              { value: "es", label: "Español" },
              { value: "en", label: "English" },
              { value: "pt", label: "Português" },
            ]}
          />
        </Section>

        <Section title={t("settings.server")}>
          <CanvasPanel className="px-4 py-3">
            <Typography type="body-sm" color="muted" truncate>
              {getServerUrl()}
            </Typography>
          </CanvasPanel>
        </Section>

        <Button
          variant="danger-soft"
          onPress={() => {
            haptics.tap();
            Alert.alert(t("chats.logoutConfirmTitle"), t("chats.logoutConfirmBody"), [
              { text: t("common.cancel"), style: "cancel" },
              { text: t("chats.logout"), style: "destructive", onPress: () => void logout() },
            ]);
          }}
        >
          {t("chats.logout")}
        </Button>
      </ScrollView>
    </View>
  );
}
