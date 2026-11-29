import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { Button, Typography, useThemeColor } from "heroui-native";
import { Bell, BellOff, Info, LogOut, MessageCircle, Pin, PinOff, SquarePen } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import type { ConversationResponse } from "@shared/types/conversation";
import ActionSheet, { type SheetAction } from "@/components/ActionSheet";
import AnimatedPressable from "@/components/AnimatedPressable";
import ConversationAvatar from "@/components/ConversationAvatar";
import ConversationRow from "@/components/ConversationRow";
import { useTabBarSpace } from "@/components/FloatingTabBar";
import ScreenHeader from "@/components/ScreenHeader";
import SearchField from "@/components/SearchField";
import Shimmer from "@/components/Shimmer";
import { conversationAvatarUrl, conversationName, messageSummary } from "@/lib/conversationDisplay";
import { formatListTime } from "@/lib/dates";
import { useChatStore } from "@/stores/chatStore";

type Filter = "all" | "unread" | "groups" | "channels";

function matchesFilter(c: ConversationResponse, filter: Filter): boolean {
  if (filter === "unread") return c.unread_count > 0;
  if (filter === "groups") return c.type === "group";
  if (filter === "channels") return c.type === "channel";
  return true;
}

export default function ChatsScreen(): JSX.Element {
  const { t, i18n } = useTranslation();
  const [muted, foreground, accent, danger] = useThemeColor(["muted", "foreground", "accent", "danger"]);
  const tabSpace = useTabBarSpace();
  const conversations = useChatStore((s) => s.conversations);
  const loading = useChatStore((s) => s.loadingConversations);
  const typing = useChatStore((s) => s.typing);
  const drafts = useChatStore((s) => s.drafts);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const updateMemberPrefs = useChatStore((s) => s.updateMemberPrefs);
  const leaveConversation = useChatStore((s) => s.leaveConversation);
  const [menuFor, setMenuFor] = useState<ConversationResponse | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(() => {
    setError(false);
    loadConversations().catch(() => setError(true));
  }, [loadConversations]);

  useEffect(() => {
    loadConversations().catch(() => setError(true));
  }, [loadConversations]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return conversations.filter(
      (c) => matchesFilter(c, filter) && (!q || conversationName(c, t).toLowerCase().includes(q)),
    );
  }, [conversations, filter, query, t]);

  const open = useCallback((id: string) => router.push(`/chat/${id}`), []);
  const openMenu = useCallback((c: ConversationResponse) => setMenuFor(c), []);

  const fail = () => Alert.alert(t("chat.actionError"));
  const menuActions: SheetAction[] = menuFor
    ? [
        {
          key: "pin",
          label: menuFor.is_pinned ? t("chats.unpin") : t("chats.pin"),
          icon: menuFor.is_pinned ? <PinOff size={20} color={foreground} /> : <Pin size={20} color={foreground} />,
          onPress: () => void updateMemberPrefs(menuFor.id, { is_pinned: !menuFor.is_pinned }).catch(fail),
        },
        {
          key: "mute",
          label: menuFor.is_muted ? t("chats.unmute") : t("chats.mute"),
          icon: menuFor.is_muted ? <Bell size={20} color={foreground} /> : <BellOff size={20} color={foreground} />,
          onPress: () => void updateMemberPrefs(menuFor.id, { is_muted: !menuFor.is_muted }).catch(fail),
        },
        {
          key: "info",
          label: t("info.title"),
          icon: <Info size={20} color={foreground} />,
          onPress: () => router.push({ pathname: "/conversation/[id]", params: { id: menuFor.id } }),
        },
        ...(menuFor.type !== "direct"
          ? [
              {
                key: "leave",
                label: menuFor.type === "channel" ? t("info.leaveChannel") : t("info.leave"),
                icon: <LogOut size={20} color={danger} />,
                danger: true,
                onPress: () => {
                  const target = menuFor;
                  Alert.alert(t("info.leaveTitle"), t("info.leaveBody", { name: conversationName(target, t) }), [
                    { text: t("common.cancel"), style: "cancel" },
                    { text: t("info.leave"), style: "destructive", onPress: () => void leaveConversation(target.id).catch(fail) },
                  ]);
                },
              },
            ]
          : []),
      ]
    : [];

  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: t("chats.filterAll") },
    { value: "unread", label: t("chats.filterUnread") },
    { value: "groups", label: t("chats.filterGroups") },
    { value: "channels", label: t("chats.filterChannels") },
  ];

  return (
    <View className="flex-1">
      <ScreenHeader
        title={t("chats.title")}
        right={
          <AnimatedPressable
            scaleTo={0.9}
            haptic="tap"
            onPress={() => router.navigate("/contacts")}
            hitSlop={8}
            className="w-10 h-10 rounded-full items-center justify-center bg-accent shadow-overlay"
            accessibilityLabel={t("chats.newChat")}
          >
            <SquarePen size={19} color="#FFFFFF" />
          </AnimatedPressable>
        }
      />

      <View className="gap-3 pb-2">
        <View className="px-4">
          <SearchField value={query} onChangeText={setQuery} placeholder={t("chats.search")} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="flex-row gap-2 px-4">
          {filters.map((f) => {
            const active = f.value === filter;
            return (
              <AnimatedPressable
                key={f.value}
                scaleTo={0.94}
                haptic="tap"
                onPress={() => setFilter(f.value)}
                className={`min-h-[38px] justify-center rounded-full px-4 py-1.5 border ${active ? "bg-accent border-accent" : "bg-surface border-border"}`}
              >
                <Typography type="body-sm" weight="medium" className={active ? "text-accent-foreground" : "text-muted"}>
                  {f.label}
                </Typography>
              </AnimatedPressable>
            );
          })}
        </ScrollView>
      </View>

      {loading && conversations.length === 0 ? (
        <View className="flex-1 gap-1 px-4 pt-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <View key={i} className="flex-row items-center gap-3 py-2.5 px-2" style={{ opacity: 1 - i * 0.12 }}>
              <Shimmer className="w-12 h-12 rounded-full" />
              <View className="flex-1 gap-2">
                <Shimmer className="h-3.5 w-36 rounded-full" />
                <Shimmer className="h-3 w-52 rounded-full" />
              </View>
            </View>
          ))}
        </View>
      ) : error && conversations.length === 0 ? (
        <View className="flex-1 items-center justify-center gap-3 px-6">
          <Typography color="muted" align="center">
            {t("chats.loadError")}
          </Typography>
          <Button variant="secondary" onPress={load}>
            {t("common.retry")}
          </Button>
        </View>
      ) : (
        <FlashList
          data={visible}
          keyExtractor={(c) => c.id}
          renderItem={({ item }) => (
            <ConversationRow
              conversation={item}
              typingNames={Object.values(typing[item.id] ?? {})}
              draft={drafts[item.id]}
              onPress={open}
              onLongPress={openMenu}
            />
          )}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={accent} colors={[accent]} />}
          contentContainerStyle={{ paddingBottom: tabSpace, paddingTop: 4 }}
          keyboardDismissMode="on-drag"
          ListEmptyComponent={
            <View className="items-center gap-3 px-8 pt-16">
              <MessageCircle size={40} color={muted} />
              <Typography color="muted" align="center">
                {query || filter !== "all" ? t("chats.noResults") : t("chats.empty")}
              </Typography>
            </View>
          }
        />
      )}
      <ActionSheet
        visible={!!menuFor}
        preview={
          menuFor ? (
            <View className="p-4 gap-3">
              <View className="flex-row items-center gap-3">
                <ConversationAvatar
                  name={conversationName(menuFor, t)}
                  url={conversationAvatarUrl(menuFor)}
                  size="lg"
                  presence={menuFor.type === "direct" ? menuFor.member_presence : null}
                />
                <View className="flex-1 gap-0.5">
                  <Typography className="font-display tracking-tight text-lg text-foreground" truncate>
                    {conversationName(menuFor, t)}
                  </Typography>
                  <View className="flex-row items-center gap-2">
                    <Typography type="body-xs" color="muted">
                      {t(`conversationTypes.${menuFor.type}`, { defaultValue: menuFor.type })}
                    </Typography>
                    {menuFor.is_pinned && <Pin size={12} color={accent} />}
                    {menuFor.is_muted && <BellOff size={12} color={muted} />}
                  </View>
                </View>
                {menuFor.unread_count > 0 && (
                  <View className="min-w-6 h-6 px-2 rounded-full bg-energy items-center justify-center">
                    <Typography type="body-xs" weight="bold" className="text-energy-foreground">
                      {menuFor.unread_count > 99 ? "99+" : String(menuFor.unread_count)}
                    </Typography>
                  </View>
                )}
              </View>
              <View className="rounded-2xl bg-surface-secondary px-3.5 py-2.5 flex-row items-center justify-between gap-2">
                <Typography type="body-sm" color="muted" className="flex-1" numberOfLines={2}>
                  {messageSummary(menuFor.last_message_type, menuFor.last_message_body, t)}
                </Typography>
                {menuFor.last_message_at ? (
                  <Typography type="body-xs" color="muted">
                    {formatListTime(menuFor.last_message_at, t, i18n.language)}
                  </Typography>
                ) : null}
              </View>
            </View>
          ) : undefined
        }
        actions={menuActions}
        onClose={() => setMenuFor(null)}
      />
    </View>
  );
}
