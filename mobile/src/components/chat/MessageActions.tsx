import * as Clipboard from "expo-clipboard";
import { BlurView } from "expo-blur";
import { Typography, useThemeColor } from "heroui-native";
import { Copy, Pencil, Reply, Trash2 } from "lucide-react-native";
import { useEffect, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Modal, Platform, Pressable, StatusBar, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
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
  onClose: () => void;
  onReply: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, emoji: string) => void;
}

const GAP = 8;
const EDGE = 12;
const BAR_HEIGHT = 56;
const BAR_WIDTH = QUICK_REACTIONS.length * 44 + 16;
const MENU_WIDTH = 230;
const ACTION_HEIGHT = 50;
const CLOSE_MS = 160;

function Action({ icon, label, danger, onPress }: { icon: ReactNode; label: string; danger?: boolean; onPress: () => void }): JSX.Element {
  return (
    <Pressable onPress={onPress} className="flex-row items-center justify-between px-4 active:bg-surface-secondary" style={{ height: ACTION_HEIGHT }}>
      <Typography weight="medium" className={danger ? "text-danger" : "text-foreground"}>
        {label}
      </Typography>
      {icon}
    </Pressable>
  );
}

/**
 * Menú del mensaje con long-press (regla de diseño del proyecto: nunca iconos
 * al pasar el dedo/mouse). La burbuja se "levanta" en su lugar exacto, con las
 * reacciones arriba y las acciones abajo, como un menú contextual anclado; si
 * no entran en pantalla, el conjunto se desplaza con un resorte hasta que entre.
 */
export default function MessageActions({
  target, own, currentUserId, onClose, onReply, onEdit, onDelete, onReact,
}: Props): JSX.Element {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const { theme } = useUniwind();
  const [foreground, danger] = useThemeColor(["foreground", "danger"]);
  const progress = useSharedValue(0);
  const closing = useSharedValue(false);

  useEffect(() => {
    if (!target) return;
    closing.set(false);
    progress.set(0);
    progress.set(withSpring(1, { damping: 18, stiffness: 220, mass: 0.8 }));
  }, [target, progress, closing]);

  const message = target?.message ?? null;
  const editable = !!message && own && message.type === "text" && !message.is_deleted;
  const canCopy = !!message?.body && !message.is_deleted;
  const canDelete = !!message && own && !message.is_deleted;
  const actionCount = 1 + (canCopy ? 1 : 0) + (editable ? 1 : 0) + (canDelete ? 1 : 0);

  // ── Layout anclado a la burbuja ──────────────────────────────────────────
  // En Android el modal (statusBarTranslucent) cuenta desde el borde de la
  // pantalla, pero measureInWindow mide desde debajo de la barra de estado.
  const statusOffset = Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 0;
  const measured = target?.rect ?? { x: 0, y: 0, width: 0, height: 0 };
  const rect = { ...measured, y: measured.y + statusOffset };
  const menuHeight = actionCount * ACTION_HEIGHT + 8;
  const previewHeight = Math.min(rect.height, screenH * 0.4);
  const topLimit = insets.top + EDGE;
  const bottomLimit = screenH - insets.bottom - EDGE;
  const blockTop = rect.y - GAP - BAR_HEIGHT;
  const blockBottom = rect.y + previewHeight + GAP + menuHeight;
  let shift = 0;
  if (blockBottom > bottomLimit) shift = bottomLimit - blockBottom;
  if (blockTop + shift < topLimit) shift = topLimit - blockTop;

  const sideStyle = (width: number) => {
    const left = own ? rect.x + rect.width - width : rect.x;
    return { left: Math.max(EDGE, Math.min(left, screenW - width - EDGE)), width };
  };

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const bubbleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: shift * progress.value }, { scale: 1 + 0.03 * progress.value }],
  }));
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.6], [0, 1], "clamp"),
    transform: [
      { translateY: shift * progress.value + interpolate(progress.value, [0, 1], [12, 0]) },
      { scale: interpolate(progress.value, [0, 1], [0.5, 1]) },
    ],
  }));
  const menuStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.6], [0, 1], "clamp"),
    transform: [
      { translateY: shift * progress.value + interpolate(progress.value, [0, 1], [-10, 0]) },
      { scale: interpolate(progress.value, [0, 1], [0.7, 1]) },
    ],
  }));

  /** Anima de vuelta a la burbuja y recién ahí desmonta; `after` corre al terminar. */
  const close = (after?: () => void) => {
    if (closing.get()) return;
    closing.set(true);
    progress.set(withTiming(0, { duration: CLOSE_MS, easing: Easing.out(Easing.quad) }));
    setTimeout(() => {
      onClose();
      after?.();
    }, CLOSE_MS);
  };

  const run = (fn: (m: ChatMessage) => void) => () => {
    if (!message) return;
    const m = message;
    close(() => fn(m));
  };

  const confirmDelete = run((m) =>
    Alert.alert(t("chat.deleteConfirmTitle"), t("chat.deleteConfirmBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("chat.delete"), style: "destructive", onPress: () => onDelete(m) },
    ]),
  );

  // La copia tiene que verse igual que la burbuja: mismo criterio que MessageBubble.
  const sticker = message && !message.is_deleted && message.type === "sticker" ? readSticker(message.metadata) : null;
  const hasAttachments = !!message && !message.is_deleted && message.attachments.length > 0;
  const isText = !!message && (message.type === "text" || message.type === "forwarded" || message.type === "code");
  const bodyText = !message
    ? ""
    : (isText || hasAttachments) && message.body
      ? message.body
      : sticker || hasAttachments
        ? ""
        : messageSummary(message.type, message.body, t);

  return (
    <Modal visible={!!target} transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent navigationBarTranslucent>
      {message && (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
            {Platform.OS === "ios" ? (
              <BlurView intensity={30} tint={theme === "light" ? "light" : "dark"} style={StyleSheet.absoluteFill} />
            ) : null}
            <View className="absolute inset-0 bg-backdrop" />
            <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel={t("common.cancel")} />
          </Animated.View>

          {/* Reacciones rápidas, pegadas arriba de la burbuja y del lado del autor. */}
          <Animated.View
            style={[
              { position: "absolute", top: rect.y - GAP - BAR_HEIGHT, height: BAR_HEIGHT, transformOrigin: own ? "right bottom" : "left bottom" },
              sideStyle(BAR_WIDTH),
              barStyle,
            ]}
          >
            <View className="flex-1 flex-row items-center justify-between rounded-full bg-overlay border border-border shadow-overlay px-2">
              {QUICK_REACTIONS.map((emoji) => {
                const mine = message.reactions.some((r) => r.emoji === emoji && r.user_ids.includes(currentUserId ?? ""));
                return (
                  <Pressable
                    key={emoji}
                    onPress={() => {
                      haptics.tap();
                      const m = message;
                      close(() => onReact(m, emoji));
                    }}
                    className={`w-10 h-10 rounded-full items-center justify-center active:scale-125 ${mine ? "bg-accent-soft" : ""}`}
                    accessibilityLabel={emoji}
                  >
                    <Typography className="text-[26px] leading-[32px]">{emoji}</Typography>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>

          {/* Copia de la burbuja en su lugar exacto, "levantada". */}
          <Animated.View
            pointerEvents="none"
            style={[{ position: "absolute", top: rect.y, left: rect.x, width: rect.width, height: previewHeight }, bubbleStyle]}
          >
            {sticker ? (
              // Los stickers van sin burbuja también en la copia.
              <View className={`flex-1 pt-2 ${own ? "items-end" : "items-start"}`}>
                <StickerView sticker={sticker} />
              </View>
            ) : (
              <View
                className={`flex-1 overflow-hidden rounded-3xl px-3.5 pt-2 pb-1.5 shadow-overlay ${
                  own ? "bg-bubble-own" : "bg-bubble-other border border-border"
                }`}
              >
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
            )}
          </Animated.View>

          {/* Acciones, debajo de la burbuja. */}
          <Animated.View
            style={[
              { position: "absolute", top: rect.y + previewHeight + GAP, transformOrigin: own ? "right top" : "left top" },
              sideStyle(MENU_WIDTH),
              menuStyle,
            ]}
          >
            <View className="overflow-hidden rounded-3xl bg-overlay border border-border shadow-overlay py-1">
              <Action icon={<Reply size={19} color={foreground} />} label={t("chat.reply")} onPress={run(onReply)} />
              {canCopy && (
                <Action
                  icon={<Copy size={19} color={foreground} />}
                  label={t("chat.copy")}
                  onPress={run((m) => {
                    void Clipboard.setStringAsync(m.body ?? "");
                    haptics.success();
                  })}
                />
              )}
              {editable && <Action icon={<Pencil size={19} color={foreground} />} label={t("chat.edit")} onPress={run(onEdit)} />}
              {canDelete && <Action icon={<Trash2 size={19} color={danger} />} label={t("chat.delete")} danger onPress={confirmDelete} />}
            </View>
          </Animated.View>
        </View>
      )}
    </Modal>
  );
}
