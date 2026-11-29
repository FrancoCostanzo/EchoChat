import * as Clipboard from "expo-clipboard";
import { BlurView } from "expo-blur";
import { Typography, useThemeColor } from "heroui-native";
import {
  Bookmark,
  BookmarkCheck,
  Copy,
  Forward,
  Info,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react-native";
import { useCallback, useEffect, type ComponentRef, type JSX, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Alert, BackHandler, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
import AnimatedPressable from "@/components/AnimatedPressable";
import { readSticker } from "@/components/chat/Attachments";
import { BubbleSurface } from "@/components/chat/MessageBubble";
import type { BubbleRect } from "@/components/chat/MessageBubble";
import { haptics } from "@/lib/haptics";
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
  isPinned?: boolean;
  /** Referencia al `BlurTargetView` del chat para blur real en Android 12+ (SDK 31+). */
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  onClose: () => void;
  onReply: (message: ChatMessage) => void;
  onThread?: (message: ChatMessage) => void;
  onForward: (message: ChatMessage) => void;
  onTogglePin?: (message: ChatMessage) => void;
  onToggleSave?: (message: ChatMessage) => void;
  onInfo?: (message: ChatMessage) => void;
  onSaveSticker?: (objectId: string) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, emoji: string) => void;
  onMoreReactions?: (message: ChatMessage) => void;
}

const GAP = 10;
const EDGE = 12;
const BAR_HEIGHT = 54;
const BAR_WIDTH = (QUICK_REACTIONS.length + 1) * 42 + 16;
const MENU_WIDTH = 236;
const ACTION_HEIGHT = 44;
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
  isPinned = false,
  blurTarget,
  onClose,
  onReply,
  onThread,
  onForward,
  onTogglePin,
  onToggleSave,
  onInfo,
  onSaveSticker,
  onEdit,
  onDelete,
  onReact,
  onMoreReactions,
}: Props): JSX.Element | null {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const { theme } = useUniwind();
  const [foreground, accent, danger] = useThemeColor(["foreground", "accent", "danger"]);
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
      progress.set(withTiming(0, { duration, easing: Easing.out(Easing.quad) }));
      // La acción elegida no puede viajar en el callback de Reanimated (hilo de UI):
      // se cierra desde JS cuando termina la animación.
      setTimeout(() => finishClose(after), duration);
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
  const deleted = !!message && (message.is_deleted || message.type === "deleted_placeholder");
  const editable = !!message && own && message.type === "text" && !deleted;
  const canCopy = !!message?.body && !deleted;
  const canDelete = !!message && own && !deleted;
  const customSticker = !deleted && message?.type === "sticker" ? readSticker(message.metadata) : null;
  const customStickerObjId = customSticker?.source === "custom" ? customSticker.object_id : null;

  const actions: { key: string; icon: ReactNode; label: string; danger?: boolean; onPress: () => void }[] = [];
  if (message) {
    const run = (fn: (m: ChatMessage) => void) => () => {
      const m = message;
      close(() => fn(m));
    };
    if (!deleted) {
      actions.push({ key: "reply", icon: <Reply size={18} color={foreground} />, label: t("chat.reply"), onPress: run(onReply) });
    }
    if (!deleted && onThread && !message.thread_id && message.type !== "system") {
      actions.push({
        key: "thread",
        icon: <MessageSquare size={18} color={foreground} />,
        label: t("chat.replyInThread"),
        onPress: run(onThread),
      });
    }
    if (!deleted && message.type !== "system") {
      actions.push({ key: "forward", icon: <Forward size={18} color={foreground} />, label: t("chat.forward"), onPress: run(onForward) });
    }
    if (!deleted && onTogglePin && message.type !== "system") {
      actions.push({
        key: "pin",
        icon: isPinned ? <PinOff size={18} color={accent} /> : <Pin size={18} color={foreground} />,
        label: isPinned ? t("chat.unpin") : t("chat.pin"),
        onPress: run(onTogglePin),
      });
    }
    if (!deleted && onToggleSave && message.type !== "system") {
      actions.push({
        key: "save",
        icon: message.is_saved ? <BookmarkCheck size={18} color={accent} /> : <Bookmark size={18} color={foreground} />,
        label: message.is_saved ? t("chat.unsave") : t("chat.save"),
        onPress: run(onToggleSave),
      });
    }
    if (customStickerObjId && onSaveSticker) {
      actions.push({
        key: "save-sticker",
        icon: <SmilePlus size={18} color={foreground} />,
        label: t("stickers.saveToCollection"),
        onPress: () => {
          const objId = customStickerObjId;
          close(() => onSaveSticker(objId));
        },
      });
    }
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
    if (!deleted && own && onInfo) {
      actions.push({
        key: "info",
        icon: <Info size={18} color={foreground} />,
        label: t("chat.messageInfo"),
        onPress: run(onInfo),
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
  const topLimit = insets.top + EDGE;
  const bottomLimit = screenH - insets.bottom - EDGE;
  const maxMenuHeight = Math.max(ACTION_HEIGHT * 4 + 8, Math.floor((bottomLimit - topLimit) * 0.56));
  const menuHeight = Math.min(actions.length * ACTION_HEIGHT + 8, maxMenuHeight);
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
        style={{ position: "absolute", top: rect.y, left: rect.x, width: rect.width }}
      >
        {/* La misma superficie que la burbuja de la lista (MessageBubble.BubbleSurface):
            con la copia anterior, hecha a mano, se veía distinta al mantener presionado. */}
        <View className={own ? "items-end" : "items-start"}>
          <BubbleSurface
            message={message}
            own={own}
            first={rect.first ?? false}
            showSender={rect.showSender ?? false}
            currentUserId={currentUserId}
            width={rect.width}
          />
        </View>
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
            {onMoreReactions && (
              <AnimatedPressable
                scaleTo={1.15}
                haptic="tap"
                onPress={() => {
                  const m = message;
                  close(() => onMoreReactions(m));
                }}
                className="w-9 h-9 rounded-full items-center justify-center bg-surface-secondary"
                accessibilityLabel={t("chat.react")}
              >
                <Plus size={18} color={foreground} />
              </AnimatedPressable>
            )}
          </View>
        </View>
      </Animated.View>

      {/* Menú de acciones */}
      <Animated.View style={[{ position: "absolute", top: menuTop, maxHeight: maxMenuHeight }, sideStyle(MENU_WIDTH), menuStyle]}>
        <View className="rounded-3xl shadow-overlay">
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            style={{ maxHeight: maxMenuHeight }}
            className="overflow-hidden rounded-3xl bg-overlay border border-border"
            contentContainerStyle={{ paddingVertical: 4 }}
          >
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
          </ScrollView>
        </View>
      </Animated.View>
    </View>
  );
}
