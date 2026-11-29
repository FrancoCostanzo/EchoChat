import { router } from "expo-router";
import { Button, Input, Switch, Typography, useThemeColor } from "heroui-native";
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

type AwayDurationKey = "none" | "1h" | "evening" | "tomorrow";

const AWAY_DURATIONS: AwayDurationKey[] = ["none", "1h", "evening", "tomorrow"];

function computeAwayUntil(key: AwayDurationKey): string | null {
  if (key === "none") return null;
  const now = new Date();
  if (key === "1h") return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  if (key === "evening") {
    const evening = new Date(now);
    evening.setHours(18, 0, 0, 0);
    if (evening.getTime() <= now.getTime()) evening.setDate(evening.getDate() + 1);
    return evening.toISOString();
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return tomorrow.toISOString();
}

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
  const setAway = useAuthStore((s) => s.setAway);
  const clearAway = useAuthStore((s) => s.clearAway);
  const accent = useThemeColor("accent");
  const [presenceError, setPresenceError] = useState(false);
  const [awayMessageDraft, setAwayMessageDraft] = useState<string | null>(null);
  const [awayDuration, setAwayDuration] = useState<AwayDurationKey>("none");
  const [awayAutoReplyDraft, setAwayAutoReplyDraft] = useState<boolean | null>(null);
  const [awayBusy, setAwayBusy] = useState(false);
  const [awayError, setAwayError] = useState(false);
  const push = usePushStore((s) => s.registration);
  const retryPush = usePushStore((s) => s.register);
  const [testState, setTestState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  const awayMessage = awayMessageDraft ?? user?.presence_message ?? "";
  const awayAutoReply = awayAutoReplyDraft ?? Boolean(user?.auto_reply_enabled);

  const currentPresence = user?.preferred_presence ?? user?.presence ?? "online";
  const isAwayActive = currentPresence === "away" && Boolean(user?.presence_message);

  const saveAway = async () => {
    if (!awayMessage.trim() || awayBusy) return;
    haptics.tap();
    setAwayBusy(true);
    setAwayError(false);
    try {
      await setAway({
        message: awayMessage.trim(),
        until: computeAwayUntil(awayDuration),
        auto_reply: awayAutoReply,
      });
      setAwayMessageDraft(null);
      setAwayAutoReplyDraft(null);
      haptics.success();
    } catch {
      setAwayError(true);
      haptics.error();
    } finally {
      setAwayBusy(false);
    }
  };

  const resetAway = async () => {
    if (awayBusy) return;
    haptics.tap();
    setAwayBusy(true);
    setAwayError(false);
    try {
      await clearAway();
      setAwayMessageDraft(null);
      setAwayDuration("none");
      setAwayAutoReplyDraft(null);
      haptics.success();
    } catch {
      setAwayError(true);
      haptics.error();
    } finally {
      setAwayBusy(false);
    }
  };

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
              const active = currentPresence === p.value;
              const hint =
                p.value === "dnd"
                  ? t("settings.presenceHints.dnd")
                  : p.value === "offline"
                    ? t("settings.presenceHints.offline")
                    : null;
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
                  <View className="flex-1">
                    <Typography weight={active ? "semibold" : "medium"} className="text-foreground">
                      {t(`settings.presenceOptions.${p.value}`)}
                    </Typography>
                    {hint ? (
                      <Typography type="body-xs" color="muted">
                        {hint}
                      </Typography>
                    ) : null}
                  </View>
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

        <Section title={t("settings.away.title")}>
          <CanvasPanel className="gap-3 p-4">
            <Input
              value={awayMessage}
              onChangeText={setAwayMessageDraft}
              placeholder={t("settings.away.placeholder")}
              maxLength={200}
            />
            <View className="gap-1.5">
              <Typography type="body-xs" color="muted">
                {t("settings.away.duration")}
              </Typography>
              <View className="flex-row flex-wrap gap-2">
                {AWAY_DURATIONS.map((key) => {
                  const selected = awayDuration === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => {
                        haptics.tap();
                        setAwayDuration(key);
                      }}
                      className={`px-3 py-1.5 rounded-full ${selected ? "bg-accent" : "bg-surface-secondary"}`}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                    >
                      <Typography
                        type="body-xs"
                        weight="semibold"
                        className={selected ? "text-accent-foreground" : "text-foreground"}
                      >
                        {t(`settings.away.durations.${key}`)}
                      </Typography>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <View className="flex-row items-center justify-between gap-3 pt-1">
              <Typography type="body-sm" className="flex-1 text-foreground">
                {t("settings.away.autoReply")}
              </Typography>
              <Switch isSelected={awayAutoReply} onSelectedChange={setAwayAutoReplyDraft} />
            </View>
            {awayError && (
              <Typography type="body-sm" className="text-danger">
                {t("chat.actionError")}
              </Typography>
            )}
            <View className="flex-row gap-2 pt-1">
              <Button
                size="sm"
                variant="secondary"
                className="flex-1"
                isDisabled={!awayMessage.trim() || awayBusy}
                onPress={() => void saveAway()}
              >
                {t("settings.away.save")}
              </Button>
              {isAwayActive && (
                <Button size="sm" variant="ghost" isDisabled={awayBusy} onPress={() => void resetAway()}>
                  {t("settings.away.clear")}
                </Button>
              )}
            </View>
          </CanvasPanel>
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
