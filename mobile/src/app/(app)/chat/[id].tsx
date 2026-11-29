import { router, useLocalSearchParams } from "expo-router";
import { Spinner, Typography, useThemeColor } from "heroui-native";
import { ChevronDown, ChevronLeft, Pin } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MemberResponse } from "@shared/types/conversation";
import type { UploadFile } from "@/lib/api";
import CanvasBackground from "@/components/CanvasBackground";
import Composer from "@/components/chat/Composer";
import DaySeparator from "@/components/chat/DaySeparator";
import MessageActions, { type MessageActionsTarget } from "@/components/chat/MessageActions";
import MessageBubble, { type BubbleRect } from "@/components/chat/MessageBubble";
import TypingIndicator from "@/components/chat/TypingIndicator";
import ConversationAvatar from "@/components/ConversationAvatar";
import GlassView from "@/components/GlassView";
import { conversationAvatarUrl, conversationName, messageSummary } from "@/lib/conversationDisplay";
import { dayKey, formatDaySeparator } from "@/lib/dates";
import { haptics } from "@/lib/haptics";
import { useAuthStore } from "@/stores/authStore";
import { useChatStore, type ChatMessage } from "@/stores/chatStore";

// Referencias fijas para los "vacíos": un `?? []` dentro de un selector de
// Zustand crea un array nuevo en cada lectura y React entra en bucle infinito.
const EMPTY: ChatMessage[] = [];
const NO_MEMBERS: MemberResponse[] = [];
/** Mensajes del mismo autor con menos de esta separación se agrupan en una racha. */
const GROUP_GAP_MS = 5 * 60 * 1000;

type Row =
  | { kind: "message"; key: string; message: ChatMessage; first: boolean; last: boolean }
  | { kind: "day"; key: string; label: string };

export default function ChatScreen(): JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const [foreground, accent] = useThemeColor(["foreground", "accent"]);
  const listRef = useRef<FlatList<Row>>(null);

  const userId = useAuthStore((s) => s.user?.id ?? null);
  const conversation = useChatStore((s) => s.conversations.find((c) => c.id === id));
  const messages = useChatStore((s) => s.messages[id] ?? EMPTY);
  const hasMore = useChatStore((s) => !!s.hasMore[id]);
  const loadingOlder = useChatStore((s) => !!s.loadingOlder[id]);
  const typingMap = useChatStore((s) => s.typing[id]);
  const pinned = useChatStore((s) => s.pinned[id]);
  const members = useChatStore((s) => s.members[id] ?? NO_MEMBERS);
  const draft = useChatStore((s) => s.drafts[id] ?? "");
  const {
    openConversation, closeConversation, loadOlder, loadMembers, sendMessage, retrySend, editMessage,
    deleteMessage, toggleReaction, emitTyping, setDraft,
  } = useChatStore.getState();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [selected, setSelected] = useState<MessageActionsTarget | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [showJump, setShowJump] = useState(false);

  const isDirect = conversation?.type === "direct";

  // Cada `id` es una pantalla nueva del stack, así que `loading` arranca en true sin resetearlo acá.
  useEffect(() => {
    openConversation(id)
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
    return closeConversation;
  }, [id, openConversation, closeConversation]);

  useEffect(() => {
    if (conversation && !isDirect) void loadMembers(id).catch(() => {});
  }, [conversation, isDirect, id, loadMembers]);

  // Filas para la lista invertida (lo más nuevo primero): rachas y separadores de día.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      const newer = messages[i + 1];
      const older = messages[i - 1];
      const sameAs = (other: ChatMessage | undefined) =>
        !!other &&
        other.type !== "system" &&
        other.sender_id === m.sender_id &&
        dayKey(other.sent_at) === dayKey(m.sent_at) &&
        Math.abs(new Date(other.sent_at ?? 0).getTime() - new Date(m.sent_at ?? 0).getTime()) < GROUP_GAP_MS;
      out.push({ kind: "message", key: m._localId ?? m.id, message: m, first: !sameAs(older), last: !sameAs(newer) });
      if (!older || dayKey(older.sent_at) !== dayKey(m.sent_at)) {
        out.push({ kind: "day", key: `day-${dayKey(m.sent_at)}`, label: formatDaySeparator(m.sent_at, t, i18n.language) });
      }
    }
    return out;
  }, [messages, t, i18n.language]);

  const typingNames = Object.values(typingMap ?? {});
  const name = conversation ? conversationName(conversation, t) : "";

  let subtitle: string | null = null;
  let subtitleAccent = false;
  if (typingNames.length) {
    subtitle = isDirect ? t("chat.typing") : t("chat.typingNamed", { name: typingNames[0] });
    subtitleAccent = true;
  } else if (isDirect && conversation?.member_presence === "online") {
    subtitle = t("chat.online");
  } else if (isDirect && conversation?.member_presence === "away") {
    subtitle = t("chat.away");
  } else if (!isDirect && members.length) {
    subtitle = t("chat.members", { count: members.length });
  }

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setActionError(false);
    try {
      await action();
    } catch {
      setActionError(true);
    }
  }, []);

  const handleReply = useCallback((m: ChatMessage) => {
    setEditing(null);
    setReplyTo(m);
  }, []);
  const handleReaction = useCallback(
    (m: ChatMessage, emoji: string) => void run(() => toggleReaction(m, emoji)),
    [run, toggleReaction],
  );
  const handleLongPress = useCallback((message: ChatMessage, rect: BubbleRect) => setSelected({ message, rect }), []);
  // Estables: el composer limpia el "escribiendo" al desmontar según estas referencias.
  const handleTyping = useCallback((typing: boolean) => emitTyping(id, typing), [emitTyping, id]);
  const handleDraft = useCallback((text: string) => setDraft(id, text), [setDraft, id]);
  const handleRetry = useCallback((m: ChatMessage) => {
    if (m._localId) void retrySend(m.conversation_id, m._localId);
  }, [retrySend]);

  const submit = (text: string, files: UploadFile[]) => {
    if (editing) {
      const target = editing;
      setEditing(null);
      if (text && text !== target.body) void run(() => editMessage(target, text));
      return;
    }
    const reply = replyTo;
    setReplyTo(null);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
    void sendMessage(id, text, files, reply);
  };

  const renderItem = ({ item }: { item: Row }) => {
    if (item.kind === "day") return <DaySeparator label={item.label} />;
    const m = item.message;
    if (m.type === "system") {
      return (
        <View className="items-center my-2 px-8">
          <Typography type="body-xs" color="muted" align="center">
            {m.body || t("messageTypes.system")}
          </Typography>
        </View>
      );
    }
    return (
      <MessageBubble
        message={m}
        own={m.sender_id === userId}
        currentUserId={userId}
        first={item.first}
        last={item.last}
        showSender={!isDirect}
        onLongPress={handleLongPress}
        onReply={handleReply}
        onToggleReaction={handleReaction}
        onRetry={handleRetry}
      />
    );
  };

  return (
    <CanvasBackground>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1">
        <GlassView className="border-x-0 border-t-0" style={{ paddingTop: insets.top }}>
          <View className="flex-row items-center gap-2 px-2 py-2">
            <Pressable
              onPress={() => router.back()}
              hitSlop={8}
              className="w-10 h-10 items-center justify-center rounded-full active:bg-surface-secondary"
              accessibilityLabel={t("chat.back")}
            >
              <ChevronLeft size={26} color={foreground} />
            </Pressable>
            <Pressable
              onPress={() => router.push({ pathname: "/conversation/[id]", params: { id } })}
              className="flex-1 flex-row items-center gap-2 rounded-2xl py-1 pr-2 active:bg-surface-secondary"
              accessibilityRole="button"
              accessibilityLabel={t("info.title")}
            >
              {conversation && (
                <ConversationAvatar
                  name={name}
                  url={conversationAvatarUrl(conversation)}
                  size="sm"
                  presence={isDirect ? conversation.member_presence : null}
                />
              )}
              <View className="flex-1">
                <Typography className="font-display text-[18px] text-foreground" truncate>
                  {name}
                </Typography>
                {subtitle ? (
                  <Typography type="body-xs" weight="medium" className={subtitleAccent ? "text-energy" : "text-muted"} truncate>
                    {subtitle}
                  </Typography>
                ) : null}
              </View>
            </Pressable>
          </View>

          {pinned && (
            <View className="flex-row items-center gap-2 mx-3 mb-2 rounded-2xl bg-surface-secondary px-3 py-2">
              <Pin size={14} color={accent} />
              <View className="flex-1">
                <Typography type="body-xs" weight="bold" className="text-accent">
                  {t("chat.pinned")}
                </Typography>
                <Typography type="body-sm" color="muted" truncate>
                  {messageSummary(pinned.type, pinned.body, t)}
                </Typography>
              </View>
            </View>
          )}
        </GlassView>

        {loading && messages.length === 0 ? (
          <View className="flex-1 items-center justify-center">
            <Spinner />
          </View>
        ) : (
          <View className="flex-1">
            <FlatList
              ref={listRef}
              data={rows}
              inverted
              keyExtractor={(row) => row.key}
              renderItem={renderItem}
              onEndReached={() => void loadOlder(id).catch(() => {})}
              onEndReachedThreshold={0.4}
              onScroll={(e) => setShowJump(e.nativeEvent.contentOffset.y > 600)}
              scrollEventThrottle={64}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              contentContainerStyle={{ paddingTop: 8, paddingBottom: 8, flexGrow: 1 }}
              initialNumToRender={20}
              windowSize={11}
              ListHeaderComponent={typingNames.length ? <TypingIndicator label={isDirect ? null : typingNames[0]} /> : undefined}
              ListFooterComponent={
                loadingOlder ? (
                  <View className="py-4 items-center">
                    <Spinner size="sm" />
                  </View>
                ) : !hasMore && messages.length > 0 ? (
                  <View className="h-4" />
                ) : undefined
              }
              ListEmptyComponent={
                // En una lista invertida el contenido vacío también se dibuja al revés.
                <View className="flex-1 items-center justify-center px-8" style={{ transform: [{ scaleY: -1 }] }}>
                  <Typography color="muted" align="center">
                    {loadError ? t("chat.loadError") : t("chat.empty")}
                  </Typography>
                </View>
              }
            />

            {showJump && (
              <Animated.View entering={FadeIn} exiting={FadeOut} className="absolute right-4 bottom-3">
                <Pressable
                  onPress={() => {
                    haptics.tap();
                    listRef.current?.scrollToOffset({ offset: 0, animated: true });
                  }}
                  accessibilityLabel={t("chat.jumpToLatest")}
                >
                  <GlassView className="w-11 h-11 rounded-full items-center justify-center shadow-overlay">
                    <ChevronDown size={22} color={foreground} />
                  </GlassView>
                </Pressable>
              </Animated.View>
            )}
          </View>
        )}

        {actionError && (
          <Pressable onPress={() => setActionError(false)} className="mx-4 mb-1 rounded-xl bg-danger-soft px-3 py-2">
            <Typography type="body-sm" className="text-danger">
              {t("chat.actionError")}
            </Typography>
          </Pressable>
        )}

        <Composer
          draft={draft}
          replyTo={replyTo}
          editing={editing}
          members={members}
          currentUserId={userId}
          bottomInset={insets.bottom}
          onCancelContext={() => {
            setReplyTo(null);
            setEditing(null);
          }}
          onChangeText={handleDraft}
          onTyping={handleTyping}
          onSubmit={submit}
        />
      </KeyboardAvoidingView>

      <MessageActions
        target={selected}
        own={!!selected && selected.message.sender_id === userId}
        currentUserId={userId}
        onClose={() => setSelected(null)}
        onReply={handleReply}
        onEdit={(m) => {
          setReplyTo(null);
          setEditing(m);
        }}
        onDelete={(m) => void run(() => deleteMessage(m))}
        onReact={handleReaction}
      />
    </CanvasBackground>
  );
}
