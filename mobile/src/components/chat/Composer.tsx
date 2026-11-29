import { Image } from "expo-image";
import { Typography, useThemeColor } from "heroui-native";
import {
  BarChart3,
  Camera,
  Check,
  Code2,
  FileText,
  Image as ImageIcon,
  Keyboard as KeyboardIcon,
  Paperclip,
  Pencil,
  Reply,
  SendHorizontal,
  Smile,
  UserRound,
  X,
} from "lucide-react-native";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, ScrollView, TextInput, View, type TextInputInstance, type TextInputSelectionChangeEvent } from "react-native";
import Animated, {
  FadeInDown,
  FadeOutDown,
  ZoomIn,
  ZoomOut,
  interpolate,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import type { MemberResponse } from "@shared/types/conversation";
import ActionSheet, { type SheetAction } from "@/components/ActionSheet";
import AnimatedPressable from "@/components/AnimatedPressable";
import ConversationAvatar from "@/components/ConversationAvatar";
import GlassView from "@/components/GlassView";
import type { UploadFile } from "@/lib/api";
import { messageSummary } from "@/lib/conversationDisplay";
import { haptics } from "@/lib/haptics";
import { MAX_ATTACHMENTS, PermissionError, pickDocuments, pickFromGallery, takePhoto } from "@/lib/pickers";
import { formatBytes } from "@/lib/storage";
import type { ChatMessage } from "@/stores/chatStore";

/** Igual que la web: sin teclear durante este tiempo se avisa "dejó de escribir". */
const TYPING_IDLE_MS = 3000;

interface Props {
  /** Borrador actual de la conversación (texto inicial y el que vuelve al salir de editar). */
  draft: string;
  replyTo: ChatMessage | null;
  editing: ChatMessage | null;
  members: MemberResponse[];
  currentUserId: string | null;
  bottomInset: number;
  stickersOpen?: boolean;
  onCancelContext: () => void;
  onChangeText: (text: string) => void;
  onTyping: (typing: boolean) => void;
  /** Texto (puede ir vacío si hay adjuntos) y archivos elegidos. En edición, `files` va vacío. */
  onSubmit: (text: string, files: UploadFile[]) => void;
  onInputFocus?: () => void;
  onOpenPoll?: () => void;
  onOpenCode?: () => void;
  onOpenContact?: () => void;
  onOpenStickers?: () => void;
}

/** "@ana" justo antes del cursor → "ana"; si no hay mención en curso, null. */
function mentionQuery(text: string, caret: number): string | null {
  const before = text.slice(0, caret);
  const match = /(?:^|\s)@([\p{L}\p{N}_.]{0,30})$/u.exec(before);
  return match ? match[1] : null;
}

export interface ComposerHandle {
  insertEmoji: (emoji: string) => void;
  focus: () => void;
}

/**
 * Composer flotante (SPATIAL_CANVAS.md: FloatingComposer): cápsula de vidrio
 * que sube de elevación con foco, sincronizada con el teclado nativo, con banda
 * de respuesta/edición arriba y autocompletado de @menciones.
 */
const Composer = forwardRef<ComposerHandle, Props>(function Composer({
  draft, replyTo, editing, members, currentUserId, bottomInset, stickersOpen = false,
  onCancelContext, onChangeText, onTyping, onSubmit, onInputFocus,
  onOpenPoll, onOpenCode, onOpenContact, onOpenStickers,
}, ref): JSX.Element {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const keyboard = useAnimatedKeyboard();
  const [muted, accent, accentForeground, foreground, background] = useThemeColor([
    "muted", "accent", "accent-foreground", "foreground", "background",
  ]);
  const inputRef = useRef<TextInputInstance>(null);
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [text, setText] = useState(draft);
  const [caret, setCaret] = useState(draft.length);
  const [focused, setFocused] = useState(false);
  const focusProgress = useSharedValue(0);
  const typingRef = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [prevEditing, setPrevEditing] = useState(editing);
  if (editing !== prevEditing) {
    setPrevEditing(editing);
    const next = editing ? (editing.body ?? "") : draft;
    setText(next);
    setCaret(next.length);
  }

  useEffect(() => {
    focusProgress.set(reducedMotion ? withTiming(focused ? 1 : 0, { duration: 1 }) : withSpring(focused ? 1 : 0, { damping: 18, stiffness: 260 }));
  }, [focused, reducedMotion, focusProgress]);

  useEffect(() => {
    if (editing || replyTo) inputRef.current?.focus();
  }, [editing, replyTo]);

  useEffect(
    () => () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (typingRef.current) onTyping(false);
    },
    [onTyping],
  );

  const stopTyping = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (typingRef.current) {
      typingRef.current = false;
      onTyping(false);
    }
  };

  const change = (value: string) => {
    setText(value);
    if (!editing) onChangeText(value);
    if (!value) {
      stopTyping();
      return;
    }
    if (!typingRef.current) {
      typingRef.current = true;
      onTyping(true);
    }
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  };

  const query = mentionQuery(text, caret);
  const suggestions = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return members
      .filter((m) => m.user_id !== currentUserId)
      .filter((m) => !q || (m.display_name ?? "").toLowerCase().includes(q) || (m.username ?? "").toLowerCase().includes(q))
      .slice(0, 5);
  }, [members, query, currentUserId]);

  useImperativeHandle(
    ref,
    () => ({
      insertEmoji: (emoji: string) => {
        const pos = Math.max(0, Math.min(caret, text.length));
        const next = text.slice(0, pos) + emoji + text.slice(pos);
        setText(next);
        setCaret(pos + emoji.length);
        if (!editing) onChangeText(next);
      },
      focus: () => {
        inputRef.current?.focus();
      },
    }),
    [caret, text, editing, onChangeText],
  );

  const pickMention = (member: MemberResponse) => {
    const label = member.display_name || member.username || "";
    const before = text.slice(0, caret).replace(/@[\p{L}\p{N}_.]*$/u, `@${label} `);
    const next = before + text.slice(caret);
    haptics.tap();
    change(next);
    setCaret(before.length);
  };

  const addFiles = async (pick: () => Promise<UploadFile[]>) => {
    setAttachError(null);
    try {
      const picked = await pick();
      if (!picked.length) return;
      haptics.light();
      setFiles((prev) => {
        const next = [...prev, ...picked];
        if (next.length > MAX_ATTACHMENTS) setAttachError(t("attach.tooMany", { count: MAX_ATTACHMENTS }));
        return next.slice(0, MAX_ATTACHMENTS);
      });
    } catch (err) {
      haptics.error();
      setAttachError(err instanceof PermissionError ? t("attach.cameraDenied") : t("attach.pickError"));
    }
  };

  const attachActions: SheetAction[] = [
    {
      key: "gallery",
      label: t("attach.gallery"),
      icon: <ImageIcon size={20} color={foreground} />,
      onPress: () => void addFiles(() => pickFromGallery(Math.max(1, MAX_ATTACHMENTS - files.length))),
    },
    { key: "camera", label: t("attach.camera"), icon: <Camera size={20} color={foreground} />, onPress: () => void addFiles(takePhoto) },
    { key: "document", label: t("attach.document"), icon: <FileText size={20} color={foreground} />, onPress: () => void addFiles(pickDocuments) },
    ...(onOpenPoll
      ? [{ key: "poll", label: t("poll.createTitle"), icon: <BarChart3 size={20} color={foreground} />, onPress: onOpenPoll }]
      : []),
    ...(onOpenCode
      ? [{ key: "code", label: t("code.createTitle"), icon: <Code2 size={20} color={foreground} />, onPress: onOpenCode }]
      : []),
    ...(onOpenContact
      ? [{ key: "contact", label: t("contactShare.pickTitle"), icon: <UserRound size={20} color={foreground} />, onPress: onOpenContact }]
      : []),
  ];

  const submit = () => {
    const value = text.trim();
    if (!value && !files.length) return;
    haptics.light();
    stopTyping();
    onSubmit(value, files);
    setText("");
    setCaret(0);
    setFiles([]);
    setAttachError(null);
  };

  const elevation = useAnimatedStyle(() => ({
    transform: [{ translateY: -focusProgress.get() * 2 }],
  }));

  // Al abrirse el teclado o la bandeja de emojis/stickers colapsa el safe-area
  // inferior para no dejar un hueco muerto de ~40px arriba del panel.
  const containerPadding = useAnimatedStyle(() => {
    if (stickersOpen) return { paddingBottom: 6 };
    const kh = keyboard.height.get();
    const inset = Platform.OS === "ios"
      ? interpolate(kh, [0, 80], [bottomInset + 8, 8], "clamp")
      : kh > 20
        ? 8
        : bottomInset + 8;
    return { paddingBottom: inset };
  }, [bottomInset, stickersOpen]);

  const context = editing ?? replyTo;
  const canSend = !!text.trim() || (!editing && files.length > 0);
  const sendScale = useSharedValue(canSend ? 1 : 0.92);

  useEffect(() => {
    sendScale.set(
      reducedMotion
        ? withTiming(canSend ? 1 : 0.92, { duration: 1 })
        : withSpring(canSend ? 1 : 0.92, { damping: 16, stiffness: 360 }),
    );
  }, [canSend, reducedMotion, sendScale]);

  const sendBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: sendScale.get() }],
  }));

  return (
    <Animated.View className="px-3 pt-1" style={containerPadding}>
      {suggestions.length > 0 && (
        <Animated.View
          entering={reducedMotion ? undefined : FadeInDown.duration(160)}
          exiting={reducedMotion ? undefined : FadeOutDown.duration(120)}
          className="mb-2"
        >
          <GlassView shadow="overlay" outerClassName="rounded-3xl" className="rounded-3xl py-1">
            {suggestions.map((m) => {
              const name = m.display_name || m.username || "";
              return (
                <Pressable key={m.user_id} onPress={() => pickMention(m)} className="flex-row items-center gap-3 px-3 py-2 active:bg-surface-secondary">
                  <ConversationAvatar name={name} url={m.avatar_url ?? null} size="sm" presence={m.presence} />
                  <View className="flex-1">
                    <Typography weight="semibold" truncate>
                      {name}
                    </Typography>
                    {m.username ? (
                      <Typography type="body-xs" color="muted" truncate>
                        @{m.username}
                      </Typography>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </GlassView>
        </Animated.View>
      )}

      <Animated.View style={elevation}>
        <GlassView
          shadow={focused ? "overlay" : "surface"}
          outerClassName="rounded-[26px]"
          className={`rounded-[26px] ${focused ? "border-accent/40" : ""}`}
        >
          {context && (
            <Animated.View
              entering={reducedMotion ? undefined : FadeInDown.duration(160)}
              exiting={reducedMotion ? undefined : FadeOutDown.duration(120)}
              className="flex-row items-center gap-2 mx-2 mt-2 rounded-2xl bg-surface-secondary px-3 py-2"
            >
              {editing ? <Pencil size={16} color={accent} /> : <Reply size={16} color={accent} />}
              <View className="flex-1 border-l-2 border-accent pl-2">
                <Typography type="body-xs" weight="bold" className="text-accent" truncate>
                  {editing
                    ? t("chat.editing")
                    : t("chat.replyingTo", { name: replyTo?.sender_display_name || replyTo?.sender_username || "" })}
                </Typography>
                <Typography type="body-sm" color="muted" truncate>
                  {messageSummary(context.type, context.body, t)}
                </Typography>
              </View>
              <AnimatedPressable
                scaleTo={0.88}
                haptic="tap"
                hitSlop={10}
                onPress={() => {
                  if (editing) stopTyping();
                  onCancelContext();
                }}
                accessibilityLabel={t("common.cancel")}
              >
                <X size={18} color={muted} />
              </AnimatedPressable>
            </Animated.View>
          )}

          {files.length > 0 && !editing && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-2 pt-2">
              {files.map((f, index) => (
                <Animated.View
                  key={`${f.uri}-${index}`}
                  entering={reducedMotion ? undefined : ZoomIn.duration(150)}
                  exiting={reducedMotion ? undefined : ZoomOut.duration(120)}
                >
                  {f.mimeType.startsWith("image/") ? (
                    <Image source={{ uri: f.uri }} style={{ width: 64, height: 64, borderRadius: 14 }} contentFit="cover" />
                  ) : (
                    <View className="w-40 h-16 rounded-[14px] bg-surface-secondary flex-row items-center gap-2 px-2.5">
                      <FileText size={20} color={accent} />
                      <View className="flex-1">
                        <Typography type="body-xs" weight="semibold" className="text-foreground" numberOfLines={2}>
                          {f.name}
                        </Typography>
                        <Typography type="body-xs" color="muted">
                          {formatBytes(f.size)}
                        </Typography>
                      </View>
                    </View>
                  )}
                  <AnimatedPressable
                    scaleTo={0.85}
                    haptic="tap"
                    onPress={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                    hitSlop={8}
                    className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-foreground items-center justify-center"
                    accessibilityLabel={t("attach.remove")}
                  >
                    <X size={14} color={background} />
                  </AnimatedPressable>
                </Animated.View>
              ))}
            </ScrollView>
          )}
          {attachError && (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(140)} exiting={reducedMotion ? undefined : FadeOutDown.duration(110)}>
              <Typography type="body-xs" className="text-danger px-4 pt-2">
                {attachError}
              </Typography>
            </Animated.View>
          )}

          <View className="flex-row items-end gap-1 pl-1.5 pr-1.5 py-1.5">
            {!editing && (
              <AnimatedPressable
                scaleTo={0.9}
                haptic="tap"
                onPress={() => setSheetOpen(true)}
                hitSlop={6}
                className="w-10 h-10 rounded-full items-center justify-center active:bg-surface-secondary"
                accessibilityRole="button"
                accessibilityLabel={t("attach.title")}
              >
                <Paperclip size={21} color={muted} />
              </AnimatedPressable>
            )}
            {!editing && onOpenStickers && (
              <AnimatedPressable
                scaleTo={0.9}
                haptic="tap"
                onPress={onOpenStickers}
                hitSlop={6}
                className={`w-9 h-10 rounded-full items-center justify-center active:bg-surface-secondary ${
                  stickersOpen ? "bg-accent-soft" : ""
                }`}
                accessibilityRole="button"
                accessibilityLabel={t("stickers.title")}
              >
                {stickersOpen ? <KeyboardIcon size={20} color={accent} /> : <Smile size={21} color={muted} />}
              </AnimatedPressable>
            )}
            <TextInput
              ref={inputRef}
              value={text}
              onChangeText={change}
              onSelectionChange={(e: TextInputSelectionChangeEvent) => setCaret(e.nativeEvent.selection.end)}
              onFocus={() => {
                setFocused(true);
                onInputFocus?.();
              }}
              onBlur={() => setFocused(false)}
              placeholder={t("chat.placeholder")}
              placeholderTextColor={muted}
              multiline
              className="flex-1 font-normal text-[16px] leading-[22px] text-foreground py-2 max-h-36"
              accessibilityLabel={t("chat.placeholder")}
            />
            <Animated.View style={sendBtnStyle}>
              <AnimatedPressable
                scaleTo={0.88}
                onPress={submit}
                disabled={!canSend}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={editing ? t("chat.saveEdit") : t("chat.send")}
                className={`w-10 h-10 rounded-full items-center justify-center ${canSend ? "bg-accent shadow-surface" : "bg-default"}`}
              >
                {editing ? (
                  <Check size={20} color={canSend ? accentForeground : muted} />
                ) : (
                  <SendHorizontal size={19} color={canSend ? accentForeground : muted} />
                )}
              </AnimatedPressable>
            </Animated.View>
          </View>
        </GlassView>
      </Animated.View>

      <ActionSheet visible={sheetOpen} title={t("attach.title")} actions={attachActions} onClose={() => setSheetOpen(false)} />
    </Animated.View>
  );
});

export default Composer;
