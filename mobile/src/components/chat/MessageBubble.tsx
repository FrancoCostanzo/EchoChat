import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Typography, useThemeColor } from "heroui-native";
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCheck,
  ChevronRight,
  Clock,
  Forward,
  MessageSquare,
  Paperclip,
  Reply,
  Smile,
  Trash2,
} from "lucide-react-native";
import { memo, useRef, type ComponentRef, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useUniwind } from "uniwind";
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
import RichContent, { RICH_TYPES } from "@/components/chat/RichContent";
import { initials, messageSummary } from "@/lib/conversationDisplay";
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
  highlighted?: boolean;
  /** Recibe dónde está la burbuja en pantalla, para abrir el menú anclado a ella. */
  onLongPress: (message: ChatMessage, rect: BubbleRect) => void;
  onReply: (message: ChatMessage) => void;
  onOpenThread?: (message: ChatMessage) => void;
  onToggleReaction: (message: ChatMessage, emoji: string) => void;
  onRetry: (message: ChatMessage) => void;
}

/** Posición de la burbuja en la ventana (coordenadas de `measureInWindow`). */
export interface BubbleRect {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Forma de la burbuja, para que la copia del menú de long-press sea idéntica. */
  first?: boolean;
  showSender?: boolean;
}

/**
 * Burbuja propia: `.echo-grad-own` de la web (degradado a 140° sobre el acento
 * #5a64ea, 10 % más claro arriba y 12 % más oscuro abajo) con `.echo-glow-own`.
 */
const OWN_GRADIENT = ["#6775EE", "#5A64EA", "#4B53C5"] as const;
const OWN_GLOW = "0 4px 18px -6px rgba(90, 100, 234, 0.48)";
/** Burbuja ajena: `shadow-[0_2px_8px_-2px_rgba(0,0,0,0.4)]` de la web (más suave en claro). */
const OTHER_SHADOW_DARK = "0 2px 8px -2px rgba(0, 0, 0, 0.4)";
const OTHER_SHADOW_LIGHT = "0 2px 8px -2px rgba(26, 27, 30, 0.12)";

/** Avatar chico del autor en grupos (como UserAvatar size="sm" de la web). Sin HeroUI
 *  a propósito: es liviano para la lista y no sufre el bug de desmontaje de Avatar. */
function SenderAvatar({ name, url, seed }: { name: string; url: string | null | undefined; seed: string | null }): JSX.Element {
  return (
    <View className="w-8 h-8 rounded-full overflow-hidden items-center justify-center" style={{ backgroundColor: userColor(seed) }}>
      <Typography className="text-white text-[12px] font-semibold">{initials(name || "?")}</Typography>
      {url ? <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
    </View>
  );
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

/**
 * Superficie de la burbuja: fondo (degradado propio o gris pizarra ajeno), sombra,
 * contenido y metadatos. La usan la burbuja de la lista y la copia del menú de
 * long-press (MessageActions), así las dos se ven exactamente iguales.
 */
export function BubbleSurface({
  message,
  own,
  first,
  showSender,
  currentUserId,
  width,
}: {
  message: ChatMessage;
  own: boolean;
  first: boolean;
  showSender: boolean;
  currentUserId: string | null;
  /**
   * Ancho fijo (la copia del menú de long-press usa el de la burbuja real). Sin él,
   * Android mide el texto en una caja que se ajusta al contenido y lo partía en otra línea.
   */
  width?: number;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const muted = useThemeColor("muted");
  const deleted = message.is_deleted || message.type === "deleted_placeholder";
  const isText = message.type === "text" || message.type === "forwarded" || message.type === "code";
  const sticker = !deleted && message.type === "sticker" ? readSticker(message.metadata) : null;
  const localFiles = message._localFiles;
  const hasAttachments = !deleted && (message.attachments.length > 0 || !!localFiles?.length);
  // Encuesta, ubicación, contacto y código se dibujan con su tarjeta, no como texto.
  const rich = !deleted && RICH_TYPES.has(message.type);
  const body = deleted
    ? t("messageTypes.deleted")
    : rich
      ? ""
      : (isText || hasAttachments) && message.body
      ? message.body
      : sticker || hasAttachments
        ? ""
        : messageSummary(message.type, message.body, t);
  const senderName = message.sender_display_name || message.sender_username || "";
  const failed = message._status === "failed";

  const { theme } = useUniwind();
  // Como la web: rounded-2xl, y la "cola" (esquina recortada) en el PRIMER mensaje
  // de la racha, del lado del autor.
  const radius = {
    borderRadius: 16,
    ...(first ? (own ? { borderTopRightRadius: 6 } : { borderTopLeftRadius: 6 }) : {}),
  };
  const mediaOnly = hasAttachments && !body && !rich;
  const padding = sticker ? "" : mediaOnly ? "p-1" : "px-3 py-1.5";
  const surface = sticker ? "" : own ? "border border-white/10" : "bg-bubble-other border border-bubble-other-border";
  const shadow = sticker ? undefined : own ? OWN_GLOW : theme === "light" ? OTHER_SHADOW_LIGHT : OTHER_SHADOW_DARK;
  const metaColor = own && !sticker ? "text-white/70" : "text-muted";

  const inner = (
    <View
      className={`overflow-hidden ${padding} ${surface} ${failed ? "opacity-70" : ""}`}
      style={[sticker ? undefined : radius, width ? { width } : undefined]}
    >
      {own && !sticker ? (
        <LinearGradient colors={OWN_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      ) : null}
      {showSender && !own && first && (
        <Typography style={{ color: userColor(message.sender_id) }} className="mb-0.5 text-[13px] font-semibold">
          {senderName}
        </Typography>
      )}

      {(message.forwarded_from_id || message.type === "forwarded") && !deleted && (
        <View className="flex-row items-center gap-1 mb-0.5">
          <Forward size={12} color={own ? "rgba(255,255,255,0.75)" : muted} />
          <Typography type="body-xs" className={`italic ${own ? "text-white/75" : "text-muted"}`}>
            {t("chat.forwarded")}
          </Typography>
        </View>
      )}

      {message.reply_to_id && !deleted && (
        <View className={`mb-1 rounded-md border-l-[3px] px-2 py-1 gap-0.5 ${own ? "bg-black/15 border-white/70" : "bg-black/10 border-accent"}`}>
          {message.reply_to_sender ? (
            <Typography className={`text-[12px] font-semibold ${own ? "text-white/90" : "text-accent"}`} truncate>
              {message.reply_to_sender}
            </Typography>
          ) : null}
          <View className="flex-row items-center gap-1">
            {message.reply_to_type === "media" ? <Paperclip size={11} color={own ? "rgba(255,255,255,0.7)" : muted} /> : null}
            <Typography className={`text-[12px] flex-shrink ${own ? "text-white/70" : "text-muted"}`} numberOfLines={1}>
              {messageSummary(message.reply_to_type, message.reply_to_body, t)}
            </Typography>
          </View>
        </View>
      )}

      {localFiles?.length ? (
        <LocalAttachmentList files={localFiles} progress={message._progress ?? 0} failed={message._status === "failed"} own={own} />
      ) : (
        hasAttachments && <AttachmentList attachments={message.attachments} own={own} />
      )}
      {sticker && <StickerView sticker={sticker} />}
      {rich && <RichContent message={message} own={own} currentUserId={currentUserId} />}

      {deleted ? (
        <View className="flex-row items-center gap-1.5">
          <Trash2 size={13} color={own ? "rgba(255,255,255,0.6)" : muted} />
          <Typography className={`italic text-[14px] ${own ? "text-white/70" : "text-muted"}`}>{body}</Typography>
        </View>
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

      <View className={`flex-row items-center justify-end gap-1 mt-0.5 ${mediaOnly ? "px-1 pb-0.5" : ""}`}>
        {message.is_saved && !deleted && (
          <Bookmark size={11} color={own && !sticker ? "rgba(255,255,255,0.8)" : muted} />
        )}
        {message.is_edited && !deleted && (
          <Typography className={`text-[10px] ${metaColor}`}>
            {t("chat.edited")}
          </Typography>
        )}
        <Typography className={`text-[10px] ${metaColor}`}>
          {formatTime(message.sent_at, i18n.language)}
        </Typography>
        {own && !deleted && <Status message={message} />}
      </View>
    </View>
  );
  return shadow ? <View style={[radius, { boxShadow: shadow }, width ? { width } : undefined]}>{inner}</View> : inner;
}

function MessageBubble({
  message,
  own,
  currentUserId,
  first,
  last,
  showSender,
  highlighted = false,
  onLongPress,
  onReply,
  onOpenThread,
  onToggleReaction,
  onRetry,
}: Props): JSX.Element {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const [accent, muted] = useThemeColor(["accent", "muted"]);
  const bubbleRef = useRef<ComponentRef<typeof View>>(null);
  const swipeX = useSharedValue(0);
  const triggered = useSharedValue(false);
  const holdScale = useSharedValue(1);

  const deleted = message.is_deleted || message.type === "deleted_placeholder";
  const senderName = message.sender_display_name || message.sender_username || "";
  const failed = message._status === "failed";
  // En grupos, los mensajes ajenos llevan el avatar del autor a la izquierda.
  const showAvatar = showSender && !own;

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
        bubbleRef.current?.measureInWindow((x, y, width, height) => onLongPress(message, { x, y, width, height, first, showSender }));
      }}
      onPress={failed ? () => onRetry(message) : undefined}
      delayLongPress={260}
    >
      <BubbleSurface message={message} own={own} first={first} showSender={showSender} currentUserId={currentUserId} />
    </Pressable>
  );

  const openMenuFromReactions = () => {
    if (message._localId) return;
    haptics.press();
    bubbleRef.current?.measureInWindow((x, y, width, height) => onLongPress(message, { x, y, width, height, first, showSender }));
  };

  return (
    <Animated.View
      entering={
        !reducedMotion && message._animateIn
          ? FadeInDown.duration(180)
              .easing(Easing.out(Easing.cubic))
              .withInitialValues({ opacity: 0, transform: [{ translateY: 10 }] })
          : undefined
      }
      className={`px-3 ${last ? "mb-3" : "mb-0.5"} ${highlighted ? "bg-accent-soft py-1.5 rounded-2xl mx-1" : ""}`}
    >
      <View className="flex-row items-end gap-2">
      {showAvatar && (
        <View className="w-8 self-end">
          {last ? <SenderAvatar name={senderName} url={message.sender_avatar_url} seed={message.sender_id} /> : null}
        </View>
      )}
      <View className={`flex-1 ${own ? "items-end" : "items-start"}`}>
      {/* Se mide este contenedor y no la burbuja: la burbuja se achica al apoyar el dedo
          (escala 0.975) y la copia del menú salía más angosta. */}
      <View ref={bubbleRef} className="relative justify-center max-w-[82%]">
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
        <Typography className="text-[11px] text-danger mt-0.5">
          {t("chat.failedTapRetry")}
        </Typography>
      )}

      {(message.thread_count ?? 0) > 0 && !deleted && onOpenThread && (
        <AnimatedPressable
          scaleTo={0.95}
          haptic="tap"
          onPress={() => onOpenThread(message)}
          className="mt-1 flex-row items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 border border-accent/25"
        >
          <MessageSquare size={12} color={accent} />
          <Typography className="text-[11px] font-semibold text-accent">
            {t("chat.threadReplies", { count: message.thread_count })}
          </Typography>
          <ChevronRight size={12} color={accent} />
        </AnimatedPressable>
      )}

      {message.reactions.length > 0 && !deleted && (
        <View className={`flex-row flex-wrap gap-1 mt-1 max-w-[82%] ${own ? "justify-end" : ""}`}>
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
                  className={`flex-row items-center gap-1 rounded-full px-1.5 py-0.5 border ${
                    mine ? "bg-accent/15 border-accent/60" : "bg-bubble-other border-bubble-other-border"
                  }`}
                >
                  <Typography className="text-[13px]">{r.emoji}</Typography>
                  <Typography className={`text-[11px] font-semibold ${mine ? "text-accent" : "text-muted"}`}>
                    {r.count}
                  </Typography>
                </AnimatedPressable>
              </Animated.View>
            );
          })}
          <AnimatedPressable
            scaleTo={0.9}
            haptic="tap"
            hitSlop={6}
            onPress={openMenuFromReactions}
            accessibilityLabel={t("chat.react")}
            className="items-center justify-center rounded-full px-1.5 py-0.5 border bg-bubble-other border-bubble-other-border"
          >
            <Smile size={13} color={muted} />
          </AnimatedPressable>
        </View>
      )}
      </View>
      </View>
    </Animated.View>
  );
}

export default memo(MessageBubble);
