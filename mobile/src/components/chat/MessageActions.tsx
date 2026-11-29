import * as Clipboard from "expo-clipboard";
import { BlurView } from "expo-blur";
import { Typography, useThemeColor } from "heroui-native";
import { Copy, Pencil, Reply, Trash2 } from "lucide-react-native";
import { useCallback, useEffect, type ComponentRef, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Alert, BackHandler, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
import AnimatedPressable from "@/components/AnimatedPressable";
import { AttachmentList, readSticker, StickerView } from "@/components/chat/Attachments";
import MessageText from "@/components/chat/MessageText";
import type { BubbleRect } from "@/components/chat/MessageBubble";
import { messageSummary } from "@/lib/conversationDisplay";
import { formatTime } from "@/lib/dates";
import { haptics } from "@/lib/haptics";
import { readMentions } from "@/lib/mentions";
import type { ChatMessage } from "@/stores/chatStore";

/** Los mismos atajos de reacción que muestra la web en el menú contextual. */
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

export interface MessageActionsTarget {
  message: ChatMessage;
  rect: BubbleRect;
}

interface Props {
  target: MessageActionsTarget | null;
  own: boolean;
  currentUserId: string | null;
  /** Referencia al `BlurTargetView` del chat para blur real en Android 12+ (SDK 31+). */
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  onClose: () => void;
  onReply: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, emoji: string) => void;
}

const GAP = 10;
const EDGE = 12;
const BAR_HEIGHT = 54;
const BAR_WIDTH = QUICK_REACTIONS.length * 44 + 16;
const MENU_WIDTH = 224;
const ACTION_HEIGHT = 48;
const CLOSE_MS = 150;
const OPEN_SPRING = { damping: 22, stiffness: 300, mass: 0.75 };

function ActionRow({
  icon,
  label,
  danger,
  last,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  danger?: boolean;
  last?: boolean;
  onPress: () => void;
}): JSX.Element {
  return (
    <AnimatedPressable
      scaleTo={0.97}
      haptic="tap"
      onPress={onPress}
      className={`flex-row items-center justify-between px-4 active:bg-surface-secondary ${last ? "" : "border-b border-separator"}`}
      style={{ height: ACTION_HEIGHT }}
    >
      <Typography weight="medium" className={danger ? "text-danger" : "text-foreground"}>
        {label}
      </Typography>
      {icon}
    </AnimatedPressable>
  );
}

/**
 * Menú contextual de mensaje con blur real de fondo y burbuja fija en su lugar
 * exacto (sin desplazar ni rebotar el mensaje seleccionado).
 *
 * La barra de reacciones y el menú se acomodan arriba o abajo según el espacio
 * libre alrededor de la burbuja.
 */
export default function MessageActions({
  target,
  own,
  currentUserId,
  blurTarget,
  onClose,
  onReply,
  onEdit,
  onDelete,
  onReact,
}: Props): JSX.Element | null {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const { theme } = useUniwind();
  const [foreground, danger] = useThemeColor(["foreground", "danger"]);
  const progress = useSharedValue(0);
  const closing = useSharedValue(false);

  const finishClose = useCallback(
    (after?: () => void) => {
      onClose();
      after?.();
    },
    [onClose],
  );

  const close = useCallback(
    (after?: () => void) => {
      if (closing.get()) return;
      closing.set(true);
      const duration = reducedMotion ? 1 : CLOSE_MS;
      progress.set(
        withTiming(0, { duration, easing: Easing.out(Easing.quad) }, (finished) => {
          if (finished) runOnJS(finishClose)(after);
        }),
      );
    },
    [closing, finishClose, progress, reducedMotion],
  );

  useEffect(() => {
    if (!target) return;
    closing.set(false);
    progress.set(0);
    progress.set(reducedMotion ? withTiming(1, { duration: 1 }) : withSpring(1, OPEN_SPRING));
  }, [target, progress, closing, reducedMotion]);

  // Botón Atrás de Android cierra el overlay sin salir del chat.
  useEffect(() => {
    if (!target) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [target, close]);

  const message = target?.message ?? null;
  const editable = !!message && own && message.type === "text" && !message.is_deleted;
  const canCopy = !!message?.body && !message.is_deleted;
  const canDelete = !!message && own && !message.is_deleted;

  const actions: { key: string; icon: ReactNode; label: string; danger?: boolean; onPress: () => void }[] = [];
  if (message) {
    const run = (fn: (m: ChatMessage) => void) => () => {
      const m = message;
      close(() => fn(m));
    };
    actions.push({ key: "reply", icon: <Reply size={18} color={foreground} />, label: t("chat.reply"), onPress: run(onReply) });
    if (canCopy) {
      actions.push({
        key: "copy",
        icon: <Copy size={18} color={foreground} />,
        label: t("chat.copy"),
        onPress: run((m) => {
          void Clipboard.setStringAsync(m.body ?? "");
          haptics.success();
        }),
      });
    }
    if (editable) {
      actions.push({ key: "edit", icon: <Pencil size={18} color={foreground} />, label: t("chat.edit"), onPress: run(onEdit) });
    }
    if (canDelete) {
      actions.push({
        key: "delete",
        icon: <Trash2 size={18} color={danger} />,
        label: t("chat.delete"),
        danger: true,
        onPress: run((m) =>
          Alert.alert(t("chat.deleteConfirmTitle"), t("chat.deleteConfirmBody"), [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("chat.delete"), style: "destructive", onPress: () => onDelete(m) },
          ]),
        ),
      });
    }
  }

  // ── Posicionamiento fijo: la burbuja NO se mueve ─────────────────────────
  const rect = target?.rect ?? { x: 0, y: 0, width: 0, height: 0 };
  const menuHeight = actions.length * ACTION_HEIGHT + 8;
  const topLimit = insets.top + EDGE;
  const bottomLimit = screenH - insets.bottom - EDGE;
  const bubbleBottom = rect.y + rect.height;

  const fitsBarAbove = rect.y - GAP - BAR_HEIGHT >= topLimit;
  const fitsMenuBelow = bubbleBottom + GAP + menuHeight <= bottomLimit;

  let barTop: number;
  let menuTop: number;

  if (fitsBarAbove && fitsMenuBelow) {
    // Caso ideal: reacciones arriba, menú abajo.
    barTop = rect.y - GAP - BAR_HEIGHT;
    menuTop = bubbleBottom + GAP;
  } else if (!fitsMenuBelow) {
    // Burbuja pegada abajo: menú arriba de la burbuja, reacciones arriba del menú.
    menuTop = Math.max(topLimit + BAR_HEIGHT + GAP, rect.y - GAP - menuHeight);
    barTop = Math.max(topLimit, menuTop - GAP - BAR_HEIGHT);
  } else {
    // Burbuja pegada arriba: reacciones abajo de la burbuja, menú debajo.
    barTop = Math.min(bottomLimit - BAR_HEIGHT - GAP - menuHeight, bubbleBottom + GAP);
    menuTop = Math.min(bottomLimit - menuHeight, barTop + BAR_HEIGHT + GAP);
  }

  const sideStyle = (width: number) => {
    const left = own ? rect.x + rect.width - width : rect.x;
    return { left: Math.max(EDGE, Math.min(left, screenW - width - EDGE)), width };
  };

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.5], [0, 1], "clamp"),
    transform: [
      { translateY: interpolate(progress.get(), [0, 1], [8, 0]) },
      { scale: interpolate(progress.get(), [0, 1], [0.85, 1]) },
    ],
  }));
  const menuStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.5], [0, 1], "clamp"),
    transform: [
      { translateY: interpolate(progress.get(), [0, 1], [-8, 0]) },
      { scale: interpolate(progress.get(), [0, 1], [0.9, 1]) },
    ],
  }));

  if (!target || !message) return null;

  const sticker = !message.is_deleted && message.type === "sticker" ? readSticker(message.metadata) : null;
  const hasAttachments = !message.is_deleted && message.attachments.length > 0;
  const isText = message.type === "text" || message.type === "forwarded" || message.type === "code";
  const bodyText =
    (isText || hasAttachments) && message.body
      ? message.body
      : sticker || hasAttachments
        ? ""
        : messageSummary(message.type, message.body, t);
  const isLight = theme === "light";

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 50 }]} pointerEvents="box-none">
      {/* Fondo desenfocado */}
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <BlurView
          blurTarget={Platform.OS === "android" ? blurTarget : undefined}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={Platform.OS === "ios" ? 36 : 28}
          tint={isLight ? "light" : "dark"}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isLight ? "rgba(26, 26, 46, 0.22)" : "rgba(6, 8, 16, 0.52)" },
          ]}
        />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel={t("common.cancel")} />
      </Animated.View>

      {/* Mensaje seleccionado en su posición exacta (sin moverlo) */}
      <View
        pointerEvents="none"
        style={{ position: "absolute", top: rect.y, left: rect.x, width: rect.width, height: rect.height }}
      >
        {sticker ? (
          <View className={`flex-1 pt-2 ${own ? "items-end" : "items-start"}`}>
            <StickerView sticker={sticker} />
          </View>
        ) : (
          <View className="flex-1 rounded-3xl shadow-overlay">
            <View
              className={`flex-1 overflow-hidden rounded-3xl px-3.5 pt-2 pb-1.5 ${
                own ? "bg-bubble-own" : "bg-bubble-other border border-border"
              }`}
            >
              {message.reply_to_id && !message.is_deleted && (
                <View className={`mb-1.5 rounded-xl border-l-[3px] px-2.5 py-1.5 ${own ? "bg-black/20 border-white/70" : "bg-surface-secondary border-accent"}`}>
                  <Typography type="body-xs" weight="bold" className={own ? "text-white" : "text-accent"} truncate>
                    {message.reply_to_sender || t("chat.reply")}
                  </Typography>
                  <Typography type="body-sm" className={own ? "text-white/85" : "text-muted"} numberOfLines={2}>
                    {messageSummary(message.reply_to_type, message.reply_to_body, t)}
                  </Typography>
                </View>
              )}
              {hasAttachments && <AttachmentList attachments={message.attachments} own={own} />}
              {message.is_deleted ? (
                <Typography className="italic text-muted">{t("messageTypes.deleted")}</Typography>
              ) : bodyText ? (
                <MessageText body={bodyText} own={own} mentions={readMentions(message.metadata)} currentUserId={currentUserId} />
              ) : null}
              {!message.is_deleted && (
                <Typography type="body-xs" className={`self-end mt-0.5 ${own ? "text-bubble-own-foreground/70" : "text-muted"}`}>
                  {formatTime(message.sent_at, i18n.language)}
                </Typography>
              )}
            </View>
          </View>
        )}
      </View>

      {/* Píldora de reacciones rápidas */}
      <Animated.View style={[{ position: "absolute", top: barTop, height: BAR_HEIGHT }, sideStyle(BAR_WIDTH), barStyle]}>
        <View className="flex-1 rounded-full shadow-overlay">
          <View className="flex-1 flex-row items-center justify-between rounded-full bg-overlay border border-border px-2">
            {QUICK_REACTIONS.map((emoji) => {
              const mine = message.reactions.some((r) => r.emoji === emoji && r.user_ids.includes(currentUserId ?? ""));
              return (
                <AnimatedPressable
                  key={emoji}
                  scaleTo={1.22}
                  haptic="tap"
                  onPress={() => {
                    const m = message;
                    close(() => onReact(m, emoji));
                  }}
                  className={`w-10 h-10 rounded-full items-center justify-center ${mine ? "bg-accent-soft" : ""}`}
                  accessibilityLabel={emoji}
                >
                  <Typography className="text-[25px] leading-[31px]">{emoji}</Typography>
                </AnimatedPressable>
              );
            })}
          </View>
        </View>
      </Animated.View>

      {/* Menú de acciones */}
      <Animated.View style={[{ position: "absolute", top: menuTop }, sideStyle(MENU_WIDTH), menuStyle]}>
        <View className="rounded-3xl shadow-overlay">
          <View className="overflow-hidden rounded-3xl bg-overlay border border-border py-1">
            {actions.map((a, idx) => (
              <ActionRow
                key={a.key}
                icon={a.icon}
                label={a.label}
                danger={a.danger}
                last={idx === actions.length - 1}
                onPress={a.onPress}
              />
            ))}
          </View>
        </View>
      </Animated.View>
    </View>
  );
}
