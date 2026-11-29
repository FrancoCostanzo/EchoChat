import { Image } from "expo-image";
import { Spinner, Typography, useThemeColor } from "heroui-native";
import { Download, FileText, Film, ImageOff, X } from "lucide-react-native";
import { memo, useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Modal, Pressable, StatusBar, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MessageAttachment } from "@shared/types/message";
import AnimatedPressable from "@/components/AnimatedPressable";
import Shimmer from "@/components/Shimmer";
import type { UploadFile } from "@/lib/api";
import { formatBytes, resolveStorageUrl, useStorageUrl } from "@/lib/storage";

/** metadata.sticker de los mensajes de tipo `sticker` (frontend/src/components/conversation/shared.ts). */
export interface MessageSticker {
  source: "custom" | "giphy";
  kind: "sticker" | "gif";
  object_id?: string | null;
  url?: string | null;
  width?: number | null;
  height?: number | null;
  alt?: string | null;
}

export function readSticker(metadata: Record<string, unknown> | null): MessageSticker | null {
  const sticker = (metadata as { sticker?: MessageSticker } | null)?.sticker;
  return sticker && typeof sticker === "object" ? sticker : null;
}

const isImage = (a: MessageAttachment) => a.object_type === "image" || !!a.mime_type?.startsWith("image/");
const isVideo = (a: MessageAttachment) => a.object_type === "video" || !!a.mime_type?.startsWith("video/");

/** Sticker o GIF "suelto", sin burbuja (igual que la web). */
export const StickerView = memo(function StickerView({ sticker }: { sticker: MessageSticker }): JSX.Element {
  const resolved = useStorageUrl(sticker.source === "custom" ? sticker.object_id : null);
  const src = sticker.source === "custom" ? resolved : sticker.url;
  const isGif = sticker.kind === "gif";
  const width = isGif ? 220 : 150;
  const ratio = sticker.width && sticker.height ? sticker.width / sticker.height : 1;
  return (
    <View style={{ width, height: width / ratio }} className={isGif ? "rounded-2xl overflow-hidden" : ""}>
      {src ? (
        <Image source={{ uri: src }} style={{ width: "100%", height: "100%" }} contentFit="contain" autoplay accessibilityLabel={sticker.alt ?? "Sticker"} />
      ) : (
        <Shimmer className="flex-1 rounded-2xl" />
      )}
    </View>
  );
});

const ZOOM_SPRING = { damping: 20, stiffness: 280 };

function ImageViewer({ attachment, onClose }: { attachment: MessageAttachment | null; onClose: () => void }): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const url = useStorageUrl(attachment?.id);

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const savedTx = useSharedValue(0);
  const savedTy = useSharedValue(0);

  useEffect(() => {
    if (attachment) {
      scale.set(1);
      savedScale.set(1);
      tx.set(0);
      ty.set(0);
      savedTx.set(0);
      savedTy.set(0);
    }
  }, [attachment, scale, savedScale, tx, ty, savedTx, savedTy]);

  const pinch = Gesture.Pinch()
    .onUpdate((e) => {
      scale.set(Math.min(4, Math.max(0.85, savedScale.get() * e.scale)));
    })
    .onEnd(() => {
      if (scale.get() <= 1.05) {
        scale.set(withSpring(1, ZOOM_SPRING));
        savedScale.set(1);
        tx.set(withSpring(0, ZOOM_SPRING));
        ty.set(withSpring(0, ZOOM_SPRING));
        savedTx.set(0);
        savedTy.set(0);
      } else {
        savedScale.set(scale.get());
      }
    });

  const pan = Gesture.Pan()
    .onUpdate((e) => {
      if (savedScale.get() > 1.05) {
        tx.set(savedTx.get() + e.translationX);
        ty.set(savedTy.get() + e.translationY);
      } else {
        // Sin zoom: arrastrar hacia abajo cierra el visor suavemente.
        ty.set(Math.max(0, e.translationY));
      }
    })
    .onEnd((e) => {
      if (savedScale.get() > 1.05) {
        savedTx.set(tx.get());
        savedTy.set(ty.get());
      } else if (e.translationY > 110 || e.velocityY > 700) {
        ty.set(
          withTiming(500, { duration: 180 }, (finished) => {
            if (finished) runOnJS(onClose)();
          }),
        );
      } else {
        ty.set(withSpring(0, ZOOM_SPRING));
      }
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (savedScale.get() > 1.1) {
        scale.set(withSpring(1, ZOOM_SPRING));
        savedScale.set(1);
        tx.set(withSpring(0, ZOOM_SPRING));
        ty.set(withSpring(0, ZOOM_SPRING));
        savedTx.set(0);
        savedTy.set(0);
      } else {
        scale.set(withSpring(2.5, ZOOM_SPRING));
        savedScale.set(2.5);
      }
    });

  const gesture = Gesture.Simultaneous(pinch, Gesture.Race(doubleTap, pan));

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.get() }, { translateY: ty.get() }, { scale: scale.get() }],
  }));

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: savedScale.get() <= 1.05 ? interpolate(ty.get(), [0, 260], [1, 0.2], "clamp") : 1,
  }));

  return (
    <Modal visible={!!attachment} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <StatusBar barStyle="light-content" />
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View className="flex-1 bg-black" style={backdropStyle}>
          {url ? (
            <GestureDetector gesture={gesture}>
              <Animated.View style={[{ flex: 1 }, imageStyle]}>
                <Image source={{ uri: url }} style={{ flex: 1 }} contentFit="contain" transition={150} />
              </Animated.View>
            </GestureDetector>
          ) : (
            <View className="flex-1 items-center justify-center">
              <Spinner />
            </View>
          )}
          <View className="absolute left-0 right-0 flex-row justify-between px-4" style={{ top: insets.top + 8 }}>
            <AnimatedPressable
              scaleTo={0.9}
              haptic="tap"
              onPress={onClose}
              hitSlop={10}
              className="w-10 h-10 rounded-full bg-black/55 items-center justify-center"
              accessibilityLabel={t("common.close")}
            >
              <X size={22} color="#fff" />
            </AnimatedPressable>
            {url ? (
              <AnimatedPressable
                scaleTo={0.9}
                haptic="tap"
                onPress={() => void Linking.openURL(url).catch(() => {})}
                hitSlop={10}
                className="w-10 h-10 rounded-full bg-black/55 items-center justify-center"
                accessibilityLabel={t("common.download")}
              >
                <Download size={20} color="#fff" />
              </AnimatedPressable>
            ) : null}
          </View>
          {attachment?.original_filename ? (
            <Typography type="body-sm" className="absolute left-0 right-0 text-center text-white/80 px-6" style={{ bottom: insets.bottom + 16 }} truncate>
              {attachment.original_filename}
            </Typography>
          ) : null}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

function ImageTile({ attachment, single, onOpen }: { attachment: MessageAttachment; single: boolean; onOpen: () => void }): JSX.Element {
  const url = useStorageUrl(attachment.id, "thumbnail");
  const ratio = attachment.image_width && attachment.image_height ? attachment.image_width / attachment.image_height : 4 / 3;
  const style = single ? { width: 240, height: Math.min(320, Math.max(140, 240 / ratio)) } : { width: 118, height: 118 };
  const { t } = useTranslation();
  const muted = useThemeColor("muted");
  // El archivo puede no existir más en el almacenamiento (borrado, retención): avisarlo en vez de un recuadro vacío.
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <View className="overflow-hidden rounded-2xl bg-surface-secondary items-center justify-center gap-1.5 px-3" style={style}>
        <ImageOff size={24} color={muted} />
        <Typography type="body-xs" color="muted" align="center">
          {t("chat.imageUnavailable")}
        </Typography>
      </View>
    );
  }
  return (
    <AnimatedPressable scaleTo={0.97} onPress={onOpen} className="overflow-hidden rounded-2xl" style={style}>
      {url ? (
        <Image
          source={{ uri: url }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          transition={150}
          onError={() => setFailed(true)}
        />
      ) : (
        <Shimmer className="flex-1 rounded-2xl" />
      )}
    </AnimatedPressable>
  );
}

function FileRow({ attachment, own }: { attachment: MessageAttachment; own: boolean }): JSX.Element {
  const { t } = useTranslation();
  const [accent] = useThemeColor(["accent"]);
  const [opening, setOpening] = useState(false);
  const iconColor = own ? "#FFFFFF" : accent;
  const open = async () => {
    setOpening(true);
    const url = await resolveStorageUrl(attachment.id);
    setOpening(false);
    if (url) void Linking.openURL(url).catch(() => {});
  };
  return (
    <Pressable onPress={() => void open()} className={`flex-row items-center gap-3 rounded-2xl px-3 py-2.5 ${own ? "bg-black/20" : "bg-surface-secondary"}`} style={{ width: 240 }}>
      <View className={`w-10 h-10 rounded-xl items-center justify-center ${own ? "bg-white/15" : "bg-accent-soft"}`}>
        {opening ? <Spinner size="sm" /> : isVideo(attachment) ? <Film size={20} color={iconColor} /> : <FileText size={20} color={iconColor} />}
      </View>
      <View className="flex-1">
        <Typography type="body-sm" weight="semibold" className={own ? "text-white" : "text-foreground"} truncate>
          {attachment.original_filename || t("messageTypes.media")}
        </Typography>
        <Typography type="body-xs" className={own ? "text-white/70" : "text-muted"}>
          {formatBytes(attachment.file_size_bytes)}
        </Typography>
      </View>
    </Pressable>
  );
}

/**
 * Adjuntos de un mensaje que todavía se está subiendo: se muestran desde el
 * archivo local (sin esperar al servidor) con el avance encima.
 */
export const LocalAttachmentList = memo(function LocalAttachmentList({
  files, progress, failed, own,
}: { files: UploadFile[]; progress: number; failed: boolean; own: boolean }): JSX.Element {
  const images = files.filter((f) => f.mimeType.startsWith("image/"));
  const others = files.filter((f) => !f.mimeType.startsWith("image/"));
  const percent = `${Math.round(progress * 100)}%`;
  const overlay = !failed && (
    <View className="absolute inset-0 items-center justify-center bg-black/35">
      <View className="rounded-full bg-black/55 px-3 py-1.5 flex-row items-center gap-2">
        <Spinner size="sm" color="#FFFFFF" />
        <Typography type="body-xs" weight="bold" className="text-white">
          {percent}
        </Typography>
      </View>
    </View>
  );
  return (
    <View className="gap-1.5 mb-1">
      {images.length > 0 && (
        <View className="flex-row flex-wrap gap-1" style={{ maxWidth: 240 }}>
          {images.map((f) => {
            const single = images.length === 1;
            const ratio = f.width && f.height ? f.width / f.height : 4 / 3;
            const style = single ? { width: 240, height: Math.min(320, Math.max(140, 240 / ratio)) } : { width: 118, height: 118 };
            return (
              <View key={f.uri} className="overflow-hidden rounded-2xl" style={style}>
                <Image source={{ uri: f.uri }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                {overlay}
              </View>
            );
          })}
        </View>
      )}
      {others.map((f) => (
        <View key={f.uri} className={`flex-row items-center gap-3 rounded-2xl px-3 py-2.5 ${own ? "bg-black/20" : "bg-surface-secondary"}`} style={{ width: 240 }}>
          <View className={`w-10 h-10 rounded-xl items-center justify-center ${own ? "bg-white/15" : "bg-accent-soft"}`}>
            {failed ? <FileText size={20} color={own ? "#FFFFFF" : undefined} /> : <Spinner size="sm" />}
          </View>
          <View className="flex-1">
            <Typography type="body-sm" weight="semibold" className={own ? "text-white" : "text-foreground"} truncate>
              {f.name}
            </Typography>
            <Typography type="body-xs" className={own ? "text-white/70" : "text-muted"}>
              {failed ? formatBytes(f.size) : `${percent} · ${formatBytes(f.size)}`}
            </Typography>
          </View>
        </View>
      ))}
    </View>
  );
});

/** Adjuntos de un mensaje: imágenes en mosaico (tocar abre el visor) y archivos como filas. */
export const AttachmentList = memo(function AttachmentList({ attachments, own }: { attachments: MessageAttachment[]; own: boolean }): JSX.Element {
  const [viewing, setViewing] = useState<MessageAttachment | null>(null);
  const images = attachments.filter(isImage);
  const files = attachments.filter((a) => !isImage(a));
  return (
    <View className="gap-1.5 mb-1">
      {images.length > 0 && (
        <View className="flex-row flex-wrap gap-1" style={{ maxWidth: 240 }}>
          {images.map((a) => (
            <ImageTile key={a.id} attachment={a} single={images.length === 1} onOpen={() => setViewing(a)} />
          ))}
        </View>
      )}
      {files.map((a) => (
        <FileRow key={a.id} attachment={a} own={own} />
      ))}
      <ImageViewer attachment={viewing} onClose={() => setViewing(null)} />
    </View>
  );
});
