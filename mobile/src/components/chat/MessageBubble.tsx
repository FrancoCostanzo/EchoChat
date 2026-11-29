import { Image } from "expo-image";
import { Typography, useThemeColor } from "heroui-native";
import { AlertCircle, Check, CheckCheck, Clock, Reply } from "lucide-react-native";
import { memo, useRef, type ComponentRef, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, View } from "react-native";
import ReanimatedSwipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import Animated, { FadeIn, interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { AttachmentList, LocalAttachmentList, readSticker, StickerView } from "@/components/chat/Attachments";
import MessageText from "@/components/chat/MessageText";
import { messageSummary } from "@/lib/conversationDisplay";
import { formatTime } from "@/lib/dates";
import { haptics } from "@/lib/haptics";
import { readMentions } from "@/lib/mentions";
import { userColor } from "@/lib/userColor";
import type { ChatMessage } from "@/stores/chatStore";

interface Props {
  message: ChatMessage;
  own: boolean;
  currentUserId: string | null;
  /** Primer mensaje de una racha del mismo autor: lleva nombre (en grupos) y esquina marcada. */
  first: boolean;
  last: boolean;
  showSender: boolean;
  /** Recibe dónde está la burbuja en pantalla, para abrir el menú anclado a ella. */
  onLongPress: (message: ChatMessage, rect: BubbleRect) => void;
  onReply: (message: ChatMessage) => void;
  onToggleReaction: (message: ChatMessage, emoji: string) => void;
  onRetry: (message: ChatMessage) => void;
}

/** Posición de la burbuja en la ventana (coordenadas de `measureInWindow`). */
export interface BubbleRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const SWIPE_TRIGGER = 56;

function ReplyHint({ translation }: { translation: SharedValue<number> }): JSX.Element {
  const accent = useThemeColor("accent");
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(translation.value, [0, SWIPE_TRIGGER], [0, 1], "clamp"),
    transform: [{ scale: interpolate(translation.value, [0, SWIPE_TRIGGER], [0.5, 1], "clamp") }],
  }));
  return (
    <Animated.View style={[{ width: SWIPE_TRIGGER, alignItems: "center", justifyContent: "center" }, style]}>
      <View className="w-8 h-8 rounded-full bg-accent-soft items-center justify-center">
        <Reply size={16} color={accent} />
      </View>
    </Animated.View>
  );
}

function Status({ message }: { message: ChatMessage }): JSX.Element {
  const [danger] = useThemeColor(["danger"]);
  const color = "rgba(255,255,255,0.75)";
  if (message._status === "sending") return <Clock size={13} color={color} />;
  if (message._status === "failed") return <AlertCircle size={14} color={danger} />;
  if (message.read_count > 0) return <CheckCheck size={15} color="#7DD3FC" />;
  if (message.delivered_count > 0) return <CheckCheck size={15} color={color} />;
  return <Check size={14} color={color} />;
}

function MessageBubble({
  message,
  own,
  currentUserId,
  first,
  last,
  showSender,
  onLongPress,
  onReply,
  onToggleReaction,
  onRetry,
}: Props): JSX.Element {
  const { t, i18n } = useTranslation();
  const swipeRef = useRef<SwipeableMethods>(null);
  const bubbleRef = useRef<ComponentRef<typeof View>>(null);
  const deleted = message.is_deleted || message.type === "deleted_placeholder";
  const isText = message.type === "text" || message.type === "forwarded" || message.type === "code";
  const sticker = !deleted && message.type === "sticker" ? readSticker(message.metadata) : null;
  const localFiles = message._localFiles;
  const hasAttachments = !deleted && (message.attachments.length > 0 || !!localFiles?.length);
  // En adjuntos el body es el epígrafe; un sticker no lleva texto.
  const body = deleted
    ? t("messageTypes.deleted")
    : (isText || hasAttachments) && message.body
      ? message.body
      : sticker || hasAttachments
        ? ""
        : messageSummary(message.type, message.body, t);
  const senderName = message.sender_display_name || message.sender_username || "";
  const failed = message._status === "failed";

  // Esquinas: la "cola" sólo en el último de la racha, del lado del autor.
  const shape = own
    ? `rounded-3xl ${first ? "" : "rounded-tr-lg"} ${last ? "rounded-br-md" : "rounded-br-lg"}`
    : `rounded-3xl ${first ? "" : "rounded-tl-lg"} ${last ? "rounded-bl-md" : "rounded-bl-lg"}`;
  // Stickers y GIFs van "sueltos", sin burbuja (igual que la web).
  const surface = sticker ? "" : own ? "bg-bubble-own shadow-surface" : "bg-bubble-other border border-border";
  const metaColor = own && !sticker ? "text-bubble-own-foreground/70" : "text-muted";

  const bubble = (
    <Pressable
      ref={bubbleRef}
      onLongPress={() => {
        if (message._localId) return;
        haptics.press();
        bubbleRef.current?.measureInWindow((x, y, width, height) => onLongPress(message, { x, y, width, height }));
      }}
      onPress={failed ? () => onRetry(message) : undefined}
      delayLongPress={280}
      className={`max-w-[82%] px-3.5 pt-2 pb-1.5 ${shape} ${surface} ${failed ? "opacity-70" : ""}`}
    >
      {showSender && !own && first && (
        <Typography type="body-sm" weight="bold" style={{ color: userColor(message.sender_id) }} className="mb-0.5">
          {senderName}
        </Typography>
      )}

      {message.reply_to_id && !deleted && (
        <View className={`mb-1.5 rounded-xl border-l-[3px] px-2.5 py-1.5 ${own ? "bg-black/20 border-white/70" : "bg-surface-secondary border-accent"}`}>
          <Typography type="body-xs" weight="bold" className={own ? "text-white" : "text-accent"} truncate>
            {message.reply_to_sender || t("chat.reply")}
          </Typography>
          <Typography type="body-sm" className={own ? "text-white/85" : "text-muted"} numberOfLines={2}>
            {messageSummary(message.reply_to_type, message.reply_to_body, t)}
          </Typography>
        </View>
      )}

      {localFiles?.length ? (
        <LocalAttachmentList files={localFiles} progress={message._progress ?? 0} failed={message._status === "failed"} own={own} />
      ) : (
        hasAttachments && <AttachmentList attachments={message.attachments} own={own} />
      )}
      {sticker && <StickerView sticker={sticker} />}

      {deleted ? (
        <Typography className={`italic ${metaColor}`}>{body}</Typography>
      ) : body ? (
        <MessageText body={body} own={own} mentions={readMentions(message.metadata)} currentUserId={currentUserId} />
      ) : null}

      {message.link_preview && !deleted && (
        <Pressable
          onPress={() => void Linking.openURL(message.link_preview!.url).catch(() => {})}
          className={`mt-1.5 overflow-hidden rounded-xl ${own ? "bg-black/20" : "bg-surface-secondary"}`}
        >
          {message.link_preview.image_url ? (
            <Image source={{ uri: message.link_preview.image_url }} style={{ width: "100%", height: 120 }} contentFit="cover" />
          ) : null}
          <View className="px-2.5 py-2 gap-0.5">
            {message.link_preview.site_name ? (
              <Typography type="body-xs" weight="semibold" className={own ? "text-white/75" : "text-accent"} truncate>
                {message.link_preview.site_name}
              </Typography>
            ) : null}
            {message.link_preview.title ? (
              <Typography type="body-sm" weight="semibold" className={own ? "text-white" : "text-foreground"} numberOfLines={2}>
                {message.link_preview.title}
              </Typography>
            ) : null}
          </View>
        </Pressable>
      )}

      <View className="flex-row items-center justify-end gap-1 mt-0.5">
        {message.is_edited && !deleted && (
          <Typography type="body-xs" className={metaColor}>
            {t("chat.edited")}
          </Typography>
        )}
        <Typography type="body-xs" className={metaColor}>
          {formatTime(message.sent_at, i18n.language)}
        </Typography>
        {own && !deleted && <Status message={message} />}
      </View>
    </Pressable>
  );

  return (
    <Animated.View entering={message._localId ? FadeIn.duration(180) : undefined} className={`px-3 ${last ? "mb-2" : "mb-0.5"}`}>
      {deleted || message._localId ? (
        <View className={own ? "items-end" : "items-start"}>{bubble}</View>
      ) : (
        <ReanimatedSwipeable
          ref={swipeRef}
          friction={2}
          leftThreshold={SWIPE_TRIGGER}
          overshootLeft={false}
          dragOffsetFromLeft={12}
          renderLeftActions={(_progress, translation) => <ReplyHint translation={translation} />}
          onSwipeableWillOpen={() => {
            haptics.tap();
            onReply(message);
          }}
          // Deslizar es un gesto para responder, no un cajón: vuelve solo a su lugar.
          onSwipeableOpen={() => swipeRef.current?.close()}
        >
          <View className={own ? "items-end" : "items-start"}>{bubble}</View>
        </ReanimatedSwipeable>
      )}

      {failed && (
        <Typography type="body-xs" className="text-danger text-right mt-0.5">
          {t("chat.failedTapRetry")}
        </Typography>
      )}

      {message.reactions.length > 0 && !deleted && (
        <View className={`flex-row flex-wrap gap-1 -mt-1 ${own ? "justify-end pr-2" : "pl-2"}`}>
          {message.reactions.map((r) => {
            const mine = !!currentUserId && r.user_ids.includes(currentUserId);
            return (
              <Pressable
                key={r.emoji}
                onPress={() => {
                  haptics.tap();
                  onToggleReaction(message, r.emoji);
                }}
                className={`flex-row items-center gap-1 rounded-full px-2 py-0.5 border ${
                  mine ? "bg-accent-soft border-accent" : "bg-surface border-border"
                }`}
              >
                <Typography type="body-sm">{r.emoji}</Typography>
                {r.count > 1 && (
                  <Typography type="body-xs" weight="semibold" className={mine ? "text-accent" : "text-muted"}>
                    {r.count}
                  </Typography>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </Animated.View>
  );
}

export default memo(MessageBubble);
