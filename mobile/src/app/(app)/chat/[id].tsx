import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { BlurTargetView } from "expo-blur";
import { router, useLocalSearchParams } from "expo-router";
import { Spinner, Typography, useThemeColor } from "heroui-native";
import { ChevronDown, ChevronLeft, Pin } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import Animated, {
  FadeInDown,
  FadeOutDown,
  ZoomIn,
  ZoomOut,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MemberResponse } from "@shared/types/conversation";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import Composer from "@/components/chat/Composer";
import DaySeparator from "@/components/chat/DaySeparator";
import ForwardSheet from "@/components/chat/ForwardSheet";
import MessageActions, { type MessageActionsTarget } from "@/components/chat/MessageActions";
import MessageBubble, { type BubbleRect } from "@/components/chat/MessageBubble";
import TypingIndicator from "@/components/chat/TypingIndicator";
import ConversationAvatar from "@/components/ConversationAvatar";
import GlassView from "@/components/GlassView";
import Shimmer from "@/components/Shimmer";
import type { UploadFile } from "@/lib/api";
import { conversationAvatarUrl, conversationName, messageSummary } from "@/lib/conversationDisplay";
import { dayKey, formatDaySeparator } from "@/lib/dates";
import { haptics } from "@/lib/haptics";
import { useAuthStore } from "@/stores/authStore";
import { useChatStore, type ChatMessage } from "@/stores/chatStore";

const EMPTY: ChatMessage[] = [];
const NO_MEMBERS: MemberResponse[] = [];
/** Mensajes del mismo autor con menos de esta separación se agrupan en una racha. */
const GROUP_GAP_MS = 5 * 60 * 1000;

type Row =
  | { kind: "message"; key: string; message: ChatMessage; first: boolean; last: boolean }
  | { kind: "day"; key: string; label: string };

function ChatSkeleton(): JSX.Element {
  const widths = ["62%", "48%", "74%", "54%", "68%", "44%"] as const;
  return (
    <View className="flex-1 justify-end gap-3 px-4 pb-4">
      {widths.map((w, i) => {
        const own = i % 3 === 1;
        return (
          <View key={i} className={own ? "items-end" : "items-start"}>
            <Shimmer className="h-11 rounded-3xl" style={{ width: w }} />
          </View>
        );
      })}
    </View>
  );
}

export default function ChatScreen(): JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const keyboard = useAnimatedKeyboard();
  const [foreground, accent] = useThemeColor(["foreground", "accent"]);
  const listRef = useRef<FlashListRef<Row>>(null);
  const blurTargetRef = useRef<ComponentRef<typeof View>>(null);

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
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null);
  const [showJump, setShowJump] = useState(false);
  const scrollOffsetRef = useRef(0);

  const isDirect = conversation?.type === "direct";

  // El teclado se sigue frame a frame con `useAnimatedKeyboard()` en las dos
  // plataformas: con edge-to-edge (obligatorio desde Expo SDK 54) Android ya no
  // achica la ventana con `adjustResize`, así que sin este padding el teclado
  // tapaba el composer (verificado en el teléfono).
  const keyboardContainerStyle = useAnimatedStyle(() => ({
    paddingBottom: keyboard.height.get(),
  }));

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
      out.push({ kind: "message", key: m._stableKey ?? m.id, message: m, first: !sameAs(older), last: !sameAs(newer) });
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
  } else if (isDirect && conversation?.member_presence) {
    const label = t(`settings.presenceOptions.${conversation.member_presence}`, {
      defaultValue: conversation.member_presence,
    });
    subtitle = conversation.member_presence_message
      ? `${label} · ${conversation.member_presence_message}`
      : label;
    subtitleAccent = conversation.member_presence === "online";
  } else if (!isDirect && members.length) {
    subtitle = t("chat.members", { count: members.length });
  }

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setActionError(false);
    try {
      await action();
    } catch {
      haptics.error();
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
  const handleLongPress = useCallback((message: ChatMessage, rect: BubbleRect) => {
    const target = blurTargetRef.current;
    // En Expo Go el BlurTargetView no es una vista nativa medible: sin
    // measureInWindow se usa la posición de la burbuja tal cual.
    if (typeof target?.measureInWindow !== "function") {
      setSelected({ message, rect });
      return;
    }
    target.measureInWindow((_x, y) => {
      setSelected({ message, rect: { ...rect, y: rect.y - y } });
    });
  }, []);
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
    if (scrollOffsetRef.current > 24) {
      listRef.current?.scrollToOffset({ offset: 0, animated: true });
    }
    void sendMessage(id, text, files, reply);
  };

  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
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
    },
    [userId, isDirect, handleLongPress, handleReply, handleReaction, handleRetry, t],
  );

  return (
    <CanvasBackground variant="chat">
      <BlurTargetView ref={blurTargetRef} style={{ flex: 1 }}>
        <Animated.View style={keyboardContainerStyle} className="flex-1">
        <GlassView className="border-x-0 border-t-0" style={{ paddingTop: insets.top }}>
          <View className="flex-row items-center gap-2 px-2 py-2">
            <AnimatedPressable
              scaleTo={0.9}
              haptic="tap"
              onPress={() => router.back()}
              hitSlop={8}
              className="w-10 h-10 items-center justify-center rounded-full active:bg-surface-secondary"
              accessibilityLabel={t("chat.back")}
            >
              <ChevronLeft size={26} color={foreground} />
            </AnimatedPressable>
            <AnimatedPressable
              scaleTo={0.98}
              haptic="tap"
              onPress={() => router.push({ pathname: "/conversation/[id]", params: { id } })}
              className="flex-1 flex-row items-center gap-2 rounded-2xl py-1 pr-2 active:bg-surface-secondary"
              accessibilityRole="button"
              accessibilityLabel={t("info.title")}
            >
              {conversation && (
                <ConversationAvatar
                  name={name}
                  url={conversationAvatarUrl(conversation)}
                  kind={conversation.type}
                  size="sm"
                  presence={isDirect ? conversation.member_presence : null}
                />
              )}
              <View className="flex-1">
                <Typography className="font-display tracking-tight text-[18px] text-foreground" truncate>
                  {name}
                </Typography>
                {subtitle ? (
                  <Typography type="body-xs" weight="medium" className={subtitleAccent ? "text-energy" : "text-muted"} truncate>
                    {subtitle}
                  </Typography>
                ) : null}
              </View>
            </AnimatedPressable>
          </View>

          {pinned && (
            <Animated.View
              entering={reducedMotion ? undefined : FadeInDown.duration(160)}
              exiting={reducedMotion ? undefined : FadeOutDown.duration(120)}
              className="flex-row items-center gap-2 mx-3 mb-2 rounded-2xl bg-surface-secondary px-3 py-2"
            >
              <Pin size={14} color={accent} />
              <View className="flex-1">
                <Typography type="body-xs" weight="bold" className="text-accent">
                  {t("chat.pinned")}
                </Typography>
                <Typography type="body-sm" color="muted" truncate>
                  {messageSummary(pinned.type, pinned.body, t)}
                </Typography>
              </View>
            </Animated.View>
          )}
        </GlassView>

        {loading && messages.length === 0 ? (
          <ChatSkeleton />
        ) : (
          <View className="flex-1">
            <FlashList
              ref={listRef}
              data={rows}
              inverted
              keyExtractor={(row) => row.key}
              getItemType={(row) => row.kind}
              renderItem={renderItem}
              onEndReached={() => void loadOlder(id).catch(() => {})}
              onEndReachedThreshold={0.4}
              onScroll={(e) => {
                const y = e.nativeEvent.contentOffset.y;
                scrollOffsetRef.current = y;
                setShowJump(y > 600);
              }}
              scrollEventThrottle={64}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              contentContainerStyle={{ paddingTop: 8, paddingBottom: 8 }}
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
                <View className="flex-1 items-center justify-center px-8 py-24" style={{ transform: [{ scaleY: -1 }] }}>
                  <Typography color="muted" align="center">
                    {loadError ? t("chat.loadError") : t("chat.empty")}
                  </Typography>
                </View>
              }
            />

            {showJump && (
              <Animated.View
                entering={reducedMotion ? undefined : ZoomIn.springify().damping(18)}
                exiting={reducedMotion ? undefined : ZoomOut.duration(130)}
                className="absolute right-4 bottom-3"
              >
                <AnimatedPressable
                  scaleTo={0.9}
                  haptic="tap"
                  onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
                  accessibilityLabel={t("chat.jumpToLatest")}
                >
                  <GlassView shadow="overlay" outerClassName="rounded-full" className="w-11 h-11 rounded-full items-center justify-center">
                    <ChevronDown size={22} color={foreground} />
                  </GlassView>
                </AnimatedPressable>
              </Animated.View>
            )}
          </View>
        )}

        {actionError && (
          <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(150)} exiting={reducedMotion ? undefined : FadeOutDown.duration(120)}>
            <Pressable onPress={() => setActionError(false)} className="mx-4 mb-1 rounded-xl bg-danger-soft px-3 py-2">
              <Typography type="body-sm" className="text-danger">
                {t("chat.actionError")}
              </Typography>
            </Pressable>
          </Animated.View>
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
        </Animated.View>
      </BlurTargetView>

      <MessageActions
        target={selected}
        own={!!selected && selected.message.sender_id === userId}
        currentUserId={userId}
        blurTarget={blurTargetRef}
        onClose={() => setSelected(null)}
        onReply={handleReply}
        onForward={setForwarding}
        onEdit={(m) => {
          setReplyTo(null);
          setEditing(m);
        }}
        onDelete={(m) => void run(() => deleteMessage(m))}
        onReact={handleReaction}
      />
      <ForwardSheet message={forwarding} onClose={() => setForwarding(null)} />
    </CanvasBackground>
  );
}
