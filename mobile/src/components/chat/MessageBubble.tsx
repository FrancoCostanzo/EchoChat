import { Image } from "expo-image";
import { Typography, useThemeColor } from "heroui-native";
import { AlertCircle, Check, CheckCheck, Clock, Reply } from "lucide-react-native";
import { memo, useRef, type ComponentRef, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeInDown,
  ZoomIn,
  ZoomOut,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import AnimatedPressable from "@/components/AnimatedPressable";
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

const SWIPE_TRIGGER = 48;
const SWIPE_MAX = 68;
const RETURN_SPRING = { damping: 20, stiffness: 320, mass: 0.7 };
const PRESS_SPRING = { damping: 18, stiffness: 380, mass: 0.6 };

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
  const reducedMotion = useReducedMotion();
  const accent = useThemeColor("accent");
  const bubbleRef = useRef<ComponentRef<typeof View>>(null);
  const swipeX = useSharedValue(0);
  const triggered = useSharedValue(false);
  const holdScale = useSharedValue(1);

  const deleted = message.is_deleted || message.type === "deleted_placeholder";
  const isText = message.type === "text" || message.type === "forwarded" || message.type === "code";
  const sticker = !deleted && message.type === "sticker" ? readSticker(message.metadata) : null;
  const localFiles = message._localFiles;
  const hasAttachments = !deleted && (message.attachments.length > 0 || !!localFiles?.length);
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
  const surface = sticker ? "" : own ? "bg-bubble-own shadow-surface" : "bg-bubble-other border border-border";
  const metaColor = own && !sticker ? "text-bubble-own-foreground/70" : "text-muted";

  const canSwipe = !deleted && !message._localId;
  // Mensajes ajenos se deslizan hacia la derecha; propios hacia la izquierda (siempre hacia adentro).
  const dir = own ? -1 : 1;

  const pan = Gesture.Pan()
    .enabled(canSwipe)
    .activeOffsetX(own ? [-16, 9999] : [-9999, 16])
    .failOffsetY([-10, 10])
    .onUpdate((e) => {
      const raw = e.translationX * dir;
      if (raw <= 0) {
        swipeX.set(0);
        return;
      }
      // Resistencia progresiva después del umbral para sensación física.
      const clamped = raw <= SWIPE_TRIGGER ? raw : SWIPE_TRIGGER + (raw - SWIPE_TRIGGER) * 0.35;
      swipeX.set(Math.min(SWIPE_MAX, clamped) * dir);
      if (raw >= SWIPE_TRIGGER && !triggered.get()) {
        triggered.set(true);
        runOnJS(haptics.tap)();
      } else if (raw < SWIPE_TRIGGER * 0.7 && triggered.get()) {
        triggered.set(false);
      }
    })
    .onEnd(() => {
      if (triggered.get()) {
        runOnJS(onReply)(message);
      }
      triggered.set(false);
      swipeX.set(withSpring(0, RETURN_SPRING));
    })
    .onFinalize(() => {
      triggered.set(false);
      swipeX.set(withSpring(0, RETURN_SPRING));
    });

  const bubbleTranslate = useAnimatedStyle(() => ({
    transform: [{ translateX: swipeX.get() }, { scale: holdScale.get() }],
  }));

  const replyHintStyle = useAnimatedStyle(() => {
    const dist = Math.abs(swipeX.get());
    return {
      opacity: interpolate(dist, [8, SWIPE_TRIGGER], [0, 1], "clamp"),
      transform: [{ scale: interpolate(dist, [8, SWIPE_TRIGGER], [0.55, 1.05], "clamp") }],
    };
  });

  const bubble = (
    <Pressable
      ref={bubbleRef}
      onPressIn={() => {
        if (!reducedMotion && !deleted && !message._localId) {
          holdScale.set(withSpring(0.975, PRESS_SPRING));
        }
      }}
      onPressOut={() => {
        if (!reducedMotion) holdScale.set(withSpring(1, PRESS_SPRING));
      }}
      onLongPress={() => {
        if (message._localId) return;
        haptics.press();
        if (!reducedMotion) holdScale.set(withSpring(1, PRESS_SPRING));
        bubbleRef.current?.measureInWindow((x, y, width, height) => onLongPress(message, { x, y, width, height }));
      }}
      onPress={failed ? () => onRetry(message) : undefined}
      delayLongPress={260}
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
    <Animated.View
      entering={
        !reducedMotion && message._animateIn
          ? FadeInDown.duration(180)
              .easing(Easing.out(Easing.cubic))
              .withInitialValues({ opacity: 0, transform: [{ translateY: 10 }] })
          : undefined
      }
      className={`px-3 ${last ? "mb-2" : "mb-0.5"}`}
    >
      <View className="relative justify-center">
        {canSwipe && (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: "absolute",
                [own ? "right" : "left"]: 4,
              },
              replyHintStyle,
            ]}
          >
            <View className="w-8 h-8 rounded-full bg-accent-soft items-center justify-center">
              <Reply size={16} color={accent} />
            </View>
          </Animated.View>
        )}
        <GestureDetector gesture={pan}>
          <Animated.View className={own ? "items-end" : "items-start"} style={bubbleTranslate}>
            {bubble}
          </Animated.View>
        </GestureDetector>
      </View>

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
              <Animated.View
                key={r.emoji}
                entering={reducedMotion ? undefined : ZoomIn.springify().damping(18)}
                exiting={reducedMotion ? undefined : ZoomOut.duration(120)}
              >
                <AnimatedPressable
                  scaleTo={0.9}
                  haptic="tap"
                  hitSlop={6}
                  onPress={() => onToggleReaction(message, r.emoji)}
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
                </AnimatedPressable>
              </Animated.View>
            );
          })}
        </View>
      )}
    </Animated.View>
  );
}

export default memo(MessageBubble);
