import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { BlurTargetView } from "expo-blur";
import { router, useLocalSearchParams } from "expo-router";
import { Button, Spinner, Typography, useThemeColor } from "heroui-native";
import { ChevronLeft, MessageSquare } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ComponentRef, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Keyboard, View } from "react-native";
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MemberResponse } from "@shared/types/conversation";
import type { MessageReaction, MessageResponse } from "@shared/types/message";
import type { UserStickerResponse } from "@shared/types/sticker";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import Composer, { type ComposerHandle } from "@/components/chat/Composer";
import ForwardSheet from "@/components/chat/ForwardSheet";
import MessageActions, { type MessageActionsTarget } from "@/components/chat/MessageActions";
import MessageBubble, { BubbleSurface, type BubbleRect } from "@/components/chat/MessageBubble";
import MessageInfoModal from "@/components/chat/MessageInfoModal";
import StickerGifModal from "@/components/chat/StickerGifModal";
import GlassView from "@/components/GlassView";
import type { UploadFile } from "@/lib/api";
import { messagesApi, stickersApi, storageApi } from "@/lib/endpoints";
import type { GiphyGif } from "@/lib/giphy";
import { haptics } from "@/lib/haptics";
import { detectBodyFormat } from "@/lib/markdown";
import { getSocket } from "@/lib/socket";
import { useAuthStore } from "@/stores/authStore";
import { useChatStore, type ChatMessage } from "@/stores/chatStore";

const NO_MEMBERS: MemberResponse[] = [];

function objectTypeFor(mimeType: string): string {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("audio/")) return "audio";
  return "document";
}

export default function ThreadScreen(): JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const keyboard = useAnimatedKeyboard();
  const [foreground, accent] = useThemeColor(["foreground", "accent"]);
  const userId = useAuthStore((s) => s.user?.id ?? null);

  const blurTargetRef = useRef<ComponentRef<typeof View>>(null);
  const listRef = useRef<FlashListRef<ChatMessage>>(null);
  const composerRef = useRef<ComposerHandle>(null);

  const [root, setRoot] = useState<ChatMessage | null>(null);
  const [replies, setReplies] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [selected, setSelected] = useState<MessageActionsTarget | null>(null);
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null);
  const [infoMessage, setInfoMessage] = useState<ChatMessage | null>(null);
  const [stickersOpen, setStickersOpen] = useState(false);
  const [reactingMessage, setReactingMessage] = useState<ChatMessage | null>(null);

  const convId = root?.conversation_id ?? "";
  const members = useChatStore((s) => (convId ? (s.members[convId] ?? NO_MEMBERS) : NO_MEMBERS));
  const { editMessage, deleteMessage, toggleReaction, toggleSaveMessage, loadMembers } = useChatStore.getState();

  const keyboardContainerStyle = useAnimatedStyle(() => ({
    paddingBottom: keyboard.height.get(),
  }));

  const loadThread = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(false);
    try {
      const { data } = await messagesApi.getThread(id);
      setRoot(data.root as ChatMessage);
      setReplies((data.replies ?? []) as ChatMessage[]);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    messagesApi
      .getThread(id)
      .then(({ data }) => {
        if (!alive) return;
        setRoot(data.root as ChatMessage);
        setReplies((data.replies ?? []) as ChatMessage[]);
        setError(false);
      })
      .catch(() => {
        if (alive) setError(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    if (convId) void loadMembers(convId).catch(() => {});
  }, [convId, loadMembers]);

  // Live socket updates for this thread
  useEffect(() => {
    const socket = getSocket();
    const rootId = root?.id;
    if (!socket || !rootId) return;

    const onNew = (msg: MessageResponse) => {
      if (msg.thread_id !== rootId) return;
      setReplies((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, { ...(msg as ChatMessage), _animateIn: true }]));
    };

    const onPatch = (patch: { id: string } & Partial<ChatMessage>) => {
      setRoot((prev) => (prev && prev.id === patch.id ? { ...prev, ...patch } : prev));
      setReplies((prev) => prev.map((m) => (m.id === patch.id ? { ...m, ...patch } : m)));
    };

    const onReaction = ({ messageId, reactions }: { messageId: string; reactions: MessageReaction[] }) => {
      setRoot((prev) => (prev && prev.id === messageId ? { ...prev, reactions } : prev));
      setReplies((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
    };

    socket.on("message:new", onNew);
    socket.on("message:edited", onPatch);
    socket.on("message:deleted", onPatch);
    socket.on("message:reaction", onReaction);
    return () => {
      socket.off("message:new", onNew);
      socket.off("message:edited", onPatch);
      socket.off("message:deleted", onPatch);
      socket.off("message:reaction", onReaction);
    };
  }, [root?.id]);

  const handleLongPress = useCallback((message: ChatMessage, rect: BubbleRect) => {
    const target = blurTargetRef.current;
    if (typeof target?.measureInWindow !== "function") {
      setSelected({ message, rect });
      return;
    }
    target.measureInWindow((_x, y) => {
      setSelected({ message, rect: { ...rect, y: rect.y - y } });
    });
  }, []);

  const handleSubmit = async (text: string, files: UploadFile[]) => {
    if (!root) return;
    if (editing) {
      const target = editing;
      setEditing(null);
      if (text && text !== target.body) {
        try {
          await editMessage(target, text);
          setReplies((prev) => prev.map((m) => (m.id === target.id ? { ...m, body: text, is_edited: true } : m)));
        } catch {
          haptics.error();
          Alert.alert(t("chat.actionError"));
        }
      }
      return;
    }

    const reply = replyTo;
    setReplyTo(null);
    setDraft("");

    try {
      const attachmentIds: string[] = [];
      for (const file of files) {
        const { data } = await storageApi.upload(file, objectTypeFor(file.mimeType));
        attachmentIds.push(data.id);
      }
      const { data } = await messagesApi.send({
        conversation_id: root.conversation_id,
        type: attachmentIds.length ? "media" : "text",
        ...(text ? { body: text, body_format: detectBodyFormat(text) } : {}),
        thread_id: root.id,
        reply_to_id: reply?.id ?? null,
        ...(attachmentIds.length ? { attachment_ids: attachmentIds } : {}),
      });
      setReplies((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, { ...(data as ChatMessage), _animateIn: true }]));
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch {
      haptics.error();
      Alert.alert(t("chat.actionError"));
    }
  };

  const handleSendSticker = async (sticker: UserStickerResponse) => {
    if (!root) return;
    const { data } = await messagesApi.send({
      conversation_id: root.conversation_id,
      type: "sticker",
      thread_id: root.id,
      metadata: {
        sticker: {
          source: "custom",
          kind: "sticker",
          object_id: sticker.object_id,
          width: sticker.width,
          height: sticker.height,
        },
      },
    });
    void stickersApi.markUsed(sticker.id).catch(() => {});
    setReplies((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, { ...(data as ChatMessage), _animateIn: true }]));
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  };

  const handleSendGif = async (gif: GiphyGif) => {
    if (!root) return;
    const { data } = await messagesApi.send({
      conversation_id: root.conversation_id,
      type: "sticker",
      thread_id: root.id,
      metadata: {
        sticker: {
          source: "giphy",
          kind: "gif",
          url: gif.url,
          width: gif.width,
          height: gif.height,
          alt: gif.title || null,
        },
      },
    });
    setReplies((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, { ...(data as ChatMessage), _animateIn: true }]));
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  };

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
              <View className="flex-1">
                <Typography className="font-display text-[18px] text-foreground">
                  {t("chat.threadTitle")}
                </Typography>
                {root && (
                  <Typography type="body-xs" color="muted">
                    {t("chat.threadReplies", { count: replies.length })}
                  </Typography>
                )}
              </View>
            </View>
          </GlassView>

          {loading ? (
            <View className="flex-1 items-center justify-center">
              <Spinner />
            </View>
          ) : error || !root ? (
            <View className="flex-1 items-center justify-center gap-3 px-6">
              <Typography color="muted" align="center">{t("chat.loadError")}</Typography>
              <Button variant="secondary" onPress={() => void loadThread()}>{t("common.retry")}</Button>
            </View>
          ) : (
            <View className="flex-1">
              <FlashList
                ref={listRef}
                data={replies}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
                contentContainerStyle={{ paddingTop: 12, paddingBottom: 12 }}
                ListHeaderComponent={
                  <View className="px-3 pb-3 mb-2 border-b border-separator">
                    <View className={root.sender_id === userId ? "items-end" : "items-start"}>
                      <View className="max-w-[88%]">
                        <BubbleSurface
                          message={root}
                          own={root.sender_id === userId}
                          first
                          showSender
                          currentUserId={userId}
                        />
                      </View>
                    </View>
                    <View className="flex-row items-center gap-1.5 mt-3 px-1">
                      <MessageSquare size={13} color={accent} />
                      <Typography type="body-xs" weight="semibold" className="text-accent">
                        {t("chat.threadReplies", { count: replies.length })}
                      </Typography>
                    </View>
                  </View>
                }
                ListEmptyComponent={
                  <View className="items-center justify-center px-8 py-12">
                    <Typography type="body-sm" color="muted" align="center">
                      {t("chat.threadEmpty")}
                    </Typography>
                  </View>
                }
                renderItem={({ item, index }) => {
                  const prev = replies[index - 1];
                  const next = replies[index + 1];
                  const first = !prev || prev.sender_id !== item.sender_id;
                  const last = !next || next.sender_id !== item.sender_id;
                  return (
                    <MessageBubble
                      message={item}
                      own={item.sender_id === userId}
                      currentUserId={userId}
                      first={first}
                      last={last}
                      showSender
                      onLongPress={handleLongPress}
                      onReply={(m) => {
                        setEditing(null);
                        setReplyTo(m);
                      }}
                      onToggleReaction={(m, emoji) => {
                        void toggleReaction(m, emoji)
                          .then(() => loadThread())
                          .catch(() => haptics.error());
                      }}
                      onRetry={() => {}}
                    />
                  );
                }}
              />
            </View>
          )}

          {root && (
            <>
              <Composer
                ref={composerRef}
                draft={draft}
                replyTo={replyTo}
                editing={editing}
                members={members}
                currentUserId={userId}
                bottomInset={insets.bottom}
                stickersOpen={stickersOpen}
                onCancelContext={() => {
                  setReplyTo(null);
                  setEditing(null);
                }}
                onChangeText={setDraft}
                onTyping={() => {}}
                onSubmit={(text, files) => void handleSubmit(text, files)}
                onInputFocus={() => setStickersOpen(false)}
                onOpenStickers={() => {
                  if (stickersOpen) {
                    setStickersOpen(false);
                    composerRef.current?.focus();
                  } else {
                    Keyboard.dismiss();
                    setStickersOpen(true);
                  }
                }}
              />
              <StickerGifModal
                mode="docked"
                visible={stickersOpen}
                onClose={() => setStickersOpen(false)}
                onSelectEmoji={(emoji) => composerRef.current?.insertEmoji(emoji)}
                onSelectSticker={handleSendSticker}
                onSelectGif={handleSendGif}
              />
            </>
          )}
        </Animated.View>
      </BlurTargetView>

      <MessageActions
        target={selected}
        own={!!selected && selected.message.sender_id === userId}
        currentUserId={userId}
        blurTarget={blurTargetRef}
        onClose={() => setSelected(null)}
        onReply={(m) => {
          setEditing(null);
          setReplyTo(m);
        }}
        onForward={setForwarding}
        onToggleSave={(m) => {
          void toggleSaveMessage(m)
            .then((saved) => {
              haptics.success();
              setReplies((prev) => prev.map((x) => (x.id === m.id ? { ...x, is_saved: saved } : x)));
            })
            .catch(() => haptics.error());
        }}
        onInfo={setInfoMessage}
        onEdit={(m) => {
          setReplyTo(null);
          setEditing(m);
        }}
        onDelete={(m) => {
          void deleteMessage(m)
            .then(() => {
              setReplies((prev) => prev.map((x) => (x.id === m.id ? { ...x, is_deleted: true } : x)));
            })
            .catch(() => haptics.error());
        }}
        onReact={(m, emoji) => {
          void toggleReaction(m, emoji)
            .then(() => loadThread())
            .catch(() => haptics.error());
        }}
        onMoreReactions={setReactingMessage}
      />
      <ForwardSheet message={forwarding} onClose={() => setForwarding(null)} />
      <MessageInfoModal message={infoMessage} onClose={() => setInfoMessage(null)} />
      <StickerGifModal
        mode="modal"
        visible={reactingMessage !== null}
        emojiOnly
        onClose={() => setReactingMessage(null)}
        onSelectEmoji={(emoji) => {
          if (!reactingMessage) return;
          const target = reactingMessage;
          void toggleReaction(target, emoji)
            .then(() => loadThread())
            .catch(() => haptics.error());
        }}
      />
    </CanvasBackground>
  );
}
