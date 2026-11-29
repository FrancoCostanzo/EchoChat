import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { Button, Spinner, Typography, useThemeColor } from "heroui-native";
import { Bell, BellOff, Info, LogOut, MessageCircle, Pin, PinOff, SquarePen } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, RefreshControl, View } from "react-native";
import type { ConversationResponse } from "@shared/types/conversation";
import ActionSheet, { type SheetAction } from "@/components/ActionSheet";
import CanvasBackground from "@/components/CanvasBackground";
import ConversationRow from "@/components/ConversationRow";
import { useTabBarSpace } from "@/components/FloatingTabBar";
import ScreenHeader from "@/components/ScreenHeader";
import SearchField from "@/components/SearchField";
import { conversationName } from "@/lib/conversationDisplay";
import { haptics } from "@/lib/haptics";
import { useChatStore } from "@/stores/chatStore";

type Filter = "all" | "unread" | "groups" | "channels";

function matchesFilter(c: ConversationResponse, filter: Filter): boolean {
  if (filter === "unread") return c.unread_count > 0;
  if (filter === "groups") return c.type === "group";
  if (filter === "channels") return c.type === "channel";
  return true;
}

export default function ChatsScreen(): JSX.Element {
  const { t } = useTranslation();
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
    <CanvasBackground>
      <ScreenHeader
        title={t("chats.title")}
        right={
          <Pressable
            onPress={() => router.navigate("/contacts")}
            hitSlop={8}
            className="w-10 h-10 rounded-full items-center justify-center bg-accent shadow-overlay"
            accessibilityLabel={t("chats.newChat")}
          >
            <SquarePen size={19} color="#FFFFFF" />
          </Pressable>
        }
      />

      <View className="px-4 gap-3 pb-2">
        <SearchField value={query} onChangeText={setQuery} placeholder={t("chats.search")} />
        <View className="flex-row gap-2">
          {filters.map((f) => {
            const active = f.value === filter;
            return (
              <Pressable
                key={f.value}
                onPress={() => {
                  haptics.tap();
                  setFilter(f.value);
                }}
                className={`rounded-full px-3.5 py-1.5 border ${active ? "bg-accent border-accent" : "bg-surface border-border"}`}
              >
                <Typography type="body-sm" weight="medium" className={active ? "text-accent-foreground" : "text-muted"}>
                  {f.label}
                </Typography>
              </Pressable>
            );
          })}
        </View>
      </View>

      {loading && conversations.length === 0 ? (
        <View className="flex-1 items-center justify-center">
          <Spinner />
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
        title={menuFor ? conversationName(menuFor, t) : undefined}
        actions={menuActions}
        onClose={() => setMenuFor(null)}
      />
    </CanvasBackground>
  );
}
