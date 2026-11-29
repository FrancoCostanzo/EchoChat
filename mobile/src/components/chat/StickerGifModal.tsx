import { BlurView } from "expo-blur";
import { Image } from "expo-image";
import { Button, Spinner, Typography, useThemeColor } from "heroui-native";
import { Maximize2, Minimize2, Plus, Smile, Sparkles, Star, X } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
import type { StickerCollection, UserStickerResponse } from "@shared/types/sticker";
import AnimatedPressable from "@/components/AnimatedPressable";
import SearchField from "@/components/SearchField";
import SegmentedControl from "@/components/SegmentedControl";
import {
  ALL_EMOJIS,
  EMOJI_CATEGORIES,
  loadRecentEmojis,
  recordRecentEmoji,
  type EmojiCategoryId,
} from "@/lib/emojis";
import { stickersApi } from "@/lib/endpoints";
import { fetchTrendingGifs, isGiphyConfigured, searchGifs, type GiphyGif } from "@/lib/giphy";
import { haptics } from "@/lib/haptics";
import { PermissionError, pickFromGallery } from "@/lib/pickers";

interface Props {
  visible: boolean;
  /** "docked": bandeja inline debajo del Composer (mantiene visible lo que escribís).
   *  "modal": hoja flotante sobre la pantalla (ej. reacciones a mensajes). */
  mode?: "modal" | "docked";
  /** Si es true, solo muestra la pestaña de Emojis y cierra al elegir uno (ej. para reacciones). */
  emojiOnly?: boolean;
  onClose: () => void;
  onSelectEmoji?: (emoji: string) => void;
  onSelectSticker?: (sticker: UserStickerResponse) => Promise<void>;
  onSelectGif?: (gif: GiphyGif) => Promise<void>;
}

type PickerTab = "emojis" | "stickers" | "gifs";

const SHEET_SPRING = { damping: 24, stiffness: 280, mass: 0.8 };
const CLOSE_MS = 175;

export default function StickerGifModal({
  visible,
  mode = "modal",
  emojiOnly = false,
  onClose,
  onSelectEmoji,
  onSelectSticker,
  onSelectGif,
}: Props): JSX.Element | null {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const keyboard = useAnimatedKeyboard();
  const { height: screenH } = useWindowDimensions();
  const { theme } = useUniwind();
  const isLight = theme === "light";
  const [foreground, accent] = useThemeColor(["foreground", "accent"]);

  const isDocked = mode === "docked";
  const collapsedH = isDocked
    ? Math.max(290, Math.round(screenH * 0.40))
    : Math.round(screenH * 0.54);
  const expandedH = isDocked
    ? Math.max(collapsedH + 100, Math.round(screenH * 0.68))
    : Math.max(collapsedH + 120, Math.round(screenH - insets.top - 16));

  const [tab, setTab] = useState<PickerTab>("emojis");
  const [emojiCategory, setEmojiCategory] = useState<EmojiCategoryId>("smileys");
  const [recentEmojis, setRecentEmojis] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  const [collection, setCollection] = useState<StickerCollection>({ packs: [], stickers: [], recents: [] });
  const [loadingStickers, setLoadingStickers] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [gifs, setGifs] = useState<GiphyGif[]>([]);
  const [loadingGifs, setLoadingGifs] = useState(false);
  const [gifError, setGifError] = useState(false);
  const [busySend, setBusySend] = useState(false);

  const openProgress = useSharedValue(0);
  const currentH = useSharedValue(collapsedH);
  const dragStartH = useSharedValue(collapsedH);

  const giphyReady = isGiphyConfigured();
  const activeTab: PickerTab = emojiOnly ? "emojis" : tab;

  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      setQuery("");
      setBusySend(false);
      setExpanded(false);
    } else if (emojiOnly) {
      setTab("emojis");
    }
  }

  useEffect(() => {
    if (!visible) return;
    if (isDocked) {
      currentH.set(0);
      currentH.set(reducedMotion ? withTiming(collapsedH, { duration: 1 }) : withSpring(collapsedH, SHEET_SPRING));
    } else {
      currentH.set(collapsedH);
      openProgress.set(0);
      openProgress.set(reducedMotion ? withTiming(1, { duration: 1 }) : withSpring(1, SHEET_SPRING));
    }
    void loadRecentEmojis().then((list) => setRecentEmojis(list));
  }, [visible, isDocked, collapsedH, currentH, openProgress, reducedMotion]);

  const animateHeight = useCallback(
    (toExpanded: boolean) => {
      setExpanded(toExpanded);
      const target = toExpanded ? expandedH : collapsedH;
      currentH.set(reducedMotion ? withTiming(target, { duration: 1 }) : withSpring(target, SHEET_SPRING));
    },
    [collapsedH, expandedH, currentH, reducedMotion],
  );

  const close = useCallback(
    (after?: () => void) => {
      const duration = reducedMotion ? 1 : CLOSE_MS;
      if (isDocked) {
        currentH.set(withTiming(0, { duration }));
      } else {
        openProgress.set(withTiming(0, { duration }));
      }
      setTimeout(() => {
        onClose();
        after?.();
      }, duration);
    },
    [isDocked, onClose, currentH, openProgress, reducedMotion],
  );

  useEffect(() => {
    if (!visible || !isDocked) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [visible, isDocked, close]);

  const loadStickers = useCallback(async (searchTerm?: string) => {
    setLoadingStickers(true);
    try {
      const { data } = await stickersApi.list(searchTerm?.trim() || undefined);
      setCollection(data);
    } catch {
      // keep previous collection on transient error
    } finally {
      setLoadingStickers(false);
    }
  }, []);

  useEffect(() => {
    if (!visible || activeTab === "emojis") return;
    if (activeTab === "stickers") {
      const timer = setTimeout(() => void loadStickers(query), query ? 250 : 0);
      return () => clearTimeout(timer);
    }
    if (!giphyReady) return;

    let alive = true;
    const timer = setTimeout(() => {
      setLoadingGifs(true);
      setGifError(false);
      const req = query.trim() ? searchGifs(query.trim()) : fetchTrendingGifs();
      req
        .then((data) => {
          if (alive) setGifs(data);
        })
        .catch(() => {
          if (alive) setGifError(true);
        })
        .finally(() => {
          if (alive) setLoadingGifs(false);
        });
    }, query ? 300 : 0);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [visible, activeTab, query, giphyReady, loadStickers]);

  const pan = Gesture.Pan()
    .activeOffsetY([-6, 6])
    .onBegin(() => {
      dragStartH.set(currentH.get());
    })
    .onUpdate((e) => {
      const next = dragStartH.get() - e.translationY;
      currentH.set(Math.max(120, Math.min(expandedH + 24, next)));
    })
    .onEnd((e) => {
      const endH = currentH.get();
      const mid = (collapsedH + expandedH) / 2;
      if ((e.velocityY > 750 && !expanded) || endH < collapsedH - 110 || (e.velocityY > 1400 && endH < mid)) {
        runOnJS(haptics.tap)();
        runOnJS(close)();
        return;
      }
      const shouldExpand = e.velocityY < -450 || (e.velocityY <= 450 && endH >= mid);
      runOnJS(haptics.tap)();
      runOnJS(animateHeight)(shouldExpand);
    });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: openProgress.get(),
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    height: currentH.get(),
    transform: [{ translateY: interpolate(openProgress.get(), [0, 1], [collapsedH + 60, 0]) }],
  }), [collapsedH]);

  const dockedStyle = useAnimatedStyle(() => {
    const kh = keyboard.height.get();
    const maxAllowed = kh > 20 ? Math.max(190, screenH - insets.top - kh - 150) : expandedH;
    return { height: Math.min(currentH.get(), maxAllowed) };
  }, [screenH, insets.top, expandedH]);

  const handlePickEmoji = (emoji: string) => {
    haptics.tap();
    void recordRecentEmoji(emoji).then((next) => setRecentEmojis(next));
    if (emojiOnly) {
      close(() => onSelectEmoji?.(emoji));
    } else {
      onSelectEmoji?.(emoji);
    }
  };

  const handleUploadSticker = async () => {
    if (uploading) return;
    setUploading(true);
    try {
      const picked = await pickFromGallery(1);
      if (!picked.length) return;
      const file = picked[0];
      if (!file.mimeType.startsWith("image/")) {
        Alert.alert(t("stickers.onlyImages"));
        return;
      }
      await stickersApi.upload(file);
      haptics.success();
      await loadStickers(query);
    } catch (err) {
      haptics.error();
      Alert.alert(err instanceof PermissionError ? t("attach.cameraDenied") : t("stickers.uploadError"));
    } finally {
      setUploading(false);
    }
  };

  const handleStickerLongPress = (sticker: UserStickerResponse) => {
    haptics.press();
    Alert.alert(
      sticker.name || t("stickers.stickerLabel"),
      undefined,
      [
        {
          text: sticker.is_favorite ? t("stickers.unfavorite") : t("stickers.favorite"),
          onPress: () => {
            void stickersApi
              .update(sticker.id, { is_favorite: !sticker.is_favorite })
              .then(() => loadStickers(query))
              .catch(() => haptics.error());
          },
        },
        {
          text: t("chat.delete"),
          style: "destructive",
          onPress: () => {
            void stickersApi
              .remove(sticker.id)
              .then(() => {
                haptics.success();
                return loadStickers(query);
              })
              .catch(() => haptics.error());
          },
        },
        { text: t("common.cancel"), style: "cancel" },
      ],
    );
  };

  const pickSticker = async (sticker: UserStickerResponse) => {
    if (busySend || !onSelectSticker) return;
    setBusySend(true);
    try {
      await onSelectSticker(sticker);
      haptics.light();
      close();
    } catch {
      haptics.error();
      Alert.alert(t("chat.actionError"));
    } finally {
      setBusySend(false);
    }
  };

  const pickGif = async (gif: GiphyGif) => {
    if (busySend || !onSelectGif) return;
    setBusySend(true);
    try {
      await onSelectGif(gif);
      haptics.light();
      close();
    } catch {
      haptics.error();
      Alert.alert(t("chat.actionError"));
    } finally {
      setBusySend(false);
    }
  };

  const orderedStickers = useMemo(() => {
    const favs = collection.stickers.filter((s) => s.is_favorite);
    const rest = collection.stickers.filter((s) => !s.is_favorite);
    return [...favs, ...rest];
  }, [collection.stickers]);

  const filteredEmojis = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return ALL_EMOJIS.filter((e) => e.k.includes(q) || e.emoji.includes(q)).map((e) => e.emoji);
    }
    if (emojiCategory === "recents") return recentEmojis;
    const cat = EMOJI_CATEGORIES.find((c) => c.id === emojiCategory) ?? EMOJI_CATEGORIES[0];
    return cat.items.map((e) => e.emoji);
  }, [query, emojiCategory, recentEmojis]);

  const searchPlaceholder =
    activeTab === "emojis"
      ? t("stickers.searchEmojis")
      : activeTab === "stickers"
        ? t("stickers.searchStickers")
        : t("stickers.searchGifs");

  if (isDocked && !visible) return null;

  const sheetContent = (
    <>
      {/* Draggable handle + compact header */}
      <GestureDetector gesture={pan}>
        <View className="border-b border-separator bg-surface/60">
          <Pressable
            onPress={() => {
              haptics.tap();
              animateHeight(!expanded);
            }}
            className="items-center pt-2 pb-1"
            accessibilityLabel={expanded ? t("stickers.collapse") : t("stickers.expand")}
          >
            <View className="h-1 w-10 rounded-full bg-muted/40" />
          </Pressable>

          {isDocked && !emojiOnly ? (
            <View className="px-3 pb-2 gap-2">
              <View className="flex-row items-center gap-1.5">
                <View className="flex-1">
                  <SegmentedControl<PickerTab>
                    value={activeTab}
                    onChange={(next) => {
                      setTab(next);
                      setQuery("");
                    }}
                    options={[
                      { value: "emojis", label: t("stickers.tabEmojis") },
                      { value: "stickers", label: t("stickers.tabStickers") },
                      { value: "gifs", label: t("stickers.tabGifs") },
                    ]}
                  />
                </View>

                {activeTab === "stickers" && (
                  <AnimatedPressable
                    scaleTo={0.92}
                    haptic="tap"
                    disabled={uploading}
                    onPress={() => void handleUploadSticker()}
                    className="w-8 h-8 rounded-full bg-accent-soft items-center justify-center"
                    accessibilityLabel={t("stickers.upload")}
                  >
                    {uploading ? <Spinner size="sm" /> : <Plus size={16} color={accent} />}
                  </AnimatedPressable>
                )}

                <AnimatedPressable
                  scaleTo={0.9}
                  haptic="tap"
                  onPress={() => animateHeight(!expanded)}
                  hitSlop={4}
                  className="w-8 h-8 rounded-full items-center justify-center active:bg-surface-secondary"
                  accessibilityLabel={expanded ? t("stickers.collapse") : t("stickers.expand")}
                >
                  {expanded ? <Minimize2 size={15} color={foreground} /> : <Maximize2 size={15} color={foreground} />}
                </AnimatedPressable>

                <AnimatedPressable
                  scaleTo={0.9}
                  haptic="tap"
                  onPress={() => close()}
                  hitSlop={4}
                  className="w-8 h-8 rounded-full items-center justify-center active:bg-surface-secondary"
                  accessibilityLabel={t("common.close")}
                >
                  <X size={17} color={foreground} />
                </AnimatedPressable>
              </View>

              <SearchField
                value={query}
                onChangeText={setQuery}
                placeholder={searchPlaceholder}
              />
            </View>
          ) : (
            <>
              <View className="flex-row items-center justify-between px-3.5 pb-2">
                <View className="flex-row items-center gap-2">
                  {activeTab === "gifs" ? <Sparkles size={18} color={accent} /> : <Smile size={18} color={accent} />}
                  <Typography className="font-display text-[17px] text-foreground">
                    {emojiOnly ? t("chat.react") : t("stickers.title")}
                  </Typography>
                </View>

                <View className="flex-row items-center gap-1.5">
                  {activeTab === "stickers" && (
                    <AnimatedPressable
                      scaleTo={0.92}
                      haptic="tap"
                      disabled={uploading}
                      onPress={() => void handleUploadSticker()}
                      className="flex-row items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1"
                    >
                      {uploading ? <Spinner size="sm" /> : <Plus size={13} color={accent} />}
                      <Typography type="body-xs" weight="semibold" className="text-accent">
                        {t("stickers.upload")}
                      </Typography>
                    </AnimatedPressable>
                  )}

                  <AnimatedPressable
                    scaleTo={0.9}
                    haptic="tap"
                    onPress={() => animateHeight(!expanded)}
                    hitSlop={6}
                    className="w-8 h-8 rounded-full items-center justify-center active:bg-surface-secondary"
                    accessibilityLabel={expanded ? t("stickers.collapse") : t("stickers.expand")}
                  >
                    {expanded ? <Minimize2 size={16} color={foreground} /> : <Maximize2 size={16} color={foreground} />}
                  </AnimatedPressable>

                  <AnimatedPressable
                    scaleTo={0.9}
                    haptic="tap"
                    onPress={() => close()}
                    hitSlop={6}
                    className="w-8 h-8 rounded-full items-center justify-center active:bg-surface-secondary"
                    accessibilityLabel={t("common.close")}
                  >
                    <X size={18} color={foreground} />
                  </AnimatedPressable>
                </View>
              </View>

              <View className="px-3.5 pb-2.5 gap-2">
                {!emojiOnly && (
                  <SegmentedControl<PickerTab>
                    value={activeTab}
                    onChange={(next) => {
                      setTab(next);
                      setQuery("");
                    }}
                    options={[
                      { value: "emojis", label: t("stickers.tabEmojis") },
                      { value: "stickers", label: t("stickers.tabStickers") },
                      { value: "gifs", label: t("stickers.tabGifs") },
                    ]}
                  />
                )}
                <SearchField
                  value={query}
                  onChangeText={(text) => {
                    setQuery(text);
                    if (text.length > 0 && !expanded) animateHeight(true);
                  }}
                  placeholder={searchPlaceholder}
                />
              </View>
            </>
          )}
        </View>
      </GestureDetector>

      {/* Body */}
            {activeTab === "emojis" ? (
              <View className="flex-1">
                {!query.trim() && (
                  <View className="border-b border-separator">
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={{ flexGrow: 0 }}
                      contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 6, gap: 4, alignItems: "center" }}
                    >
                      {recentEmojis.length > 0 && (
                        <AnimatedPressable
                          scaleTo={0.92}
                          haptic="tap"
                          onPress={() => setEmojiCategory("recents")}
                          className={`w-10 h-9 items-center justify-center rounded-xl ${
                            emojiCategory === "recents" ? "bg-accent-soft" : ""
                          }`}
                          accessibilityLabel={t("stickers.recents")}
                        >
                          <Typography className="text-[18px]">🕘</Typography>
                        </AnimatedPressable>
                      )}
                      {EMOJI_CATEGORIES.map((cat) => {
                        const active = emojiCategory === cat.id;
                        return (
                          <AnimatedPressable
                            key={cat.id}
                            scaleTo={0.92}
                            haptic="tap"
                            onPress={() => setEmojiCategory(cat.id)}
                            className={`w-10 h-9 items-center justify-center rounded-xl ${
                              active ? "bg-accent-soft" : ""
                            }`}
                            accessibilityLabel={t(`stickers.emojiCategories.${cat.id}`)}
                          >
                            <Typography className="text-[18px]">{cat.icon}</Typography>
                          </AnimatedPressable>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                <ScrollView
                  className="flex-1"
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ padding: 10, paddingBottom: Math.max(insets.bottom, 16) + 12 }}
                >
                  {!query.trim() && (
                    <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-1.5 pb-2">
                      {emojiCategory === "recents"
                        ? t("stickers.recents")
                        : t(`stickers.emojiCategories.${emojiCategory}`)}
                    </Typography>
                  )}

                  {filteredEmojis.length === 0 ? (
                    <View className="items-center justify-center py-12 px-6">
                      <Typography color="muted" align="center">{t("stickers.noEmojis")}</Typography>
                    </View>
                  ) : (
                    <View className="flex-row flex-wrap">
                      {filteredEmojis.map((emoji) => (
                        <AnimatedPressable
                          key={emoji}
                          scaleTo={1.2}
                          haptic="tap"
                          onPress={() => handlePickEmoji(emoji)}
                          className="items-center justify-center py-1.5 rounded-xl active:bg-surface-secondary"
                          style={{ width: "12.5%" }}
                          accessibilityLabel={emoji}
                        >
                          <Typography className="text-[26px] leading-[32px]">{emoji}</Typography>
                        </AnimatedPressable>
                      ))}
                    </View>
                  )}
                </ScrollView>
              </View>
            ) : activeTab === "stickers" ? (
              loadingStickers && orderedStickers.length === 0 ? (
                <View className="flex-1 items-center justify-center">
                  <Spinner />
                </View>
              ) : (
                <ScrollView
                  className="flex-1"
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ padding: 14, paddingBottom: Math.max(insets.bottom, 16) + 12, gap: 14 }}
                >
                  {!query.trim() && collection.recents.length > 0 && (
                    <View className="gap-2">
                      <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-1">
                        {t("stickers.recents")}
                      </Typography>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                        {collection.recents.map((st) => (
                          <AnimatedPressable
                            key={`rec-${st.id}`}
                            scaleTo={0.92}
                            haptic="tap"
                            onPress={() => void pickSticker(st)}
                            onLongPress={() => handleStickerLongPress(st)}
                            className="w-18 h-18 rounded-2xl bg-surface border border-border items-center justify-center p-1.5"
                          >
                            {st.url ? (
                              <Image source={{ uri: st.url }} style={{ width: 58, height: 58 }} contentFit="contain" autoplay />
                            ) : null}
                          </AnimatedPressable>
                        ))}
                      </ScrollView>
                    </View>
                  )}

                  {orderedStickers.length === 0 ? (
                    <View className="items-center justify-center py-10 px-6 gap-2.5">
                      <View className="w-12 h-12 rounded-2xl bg-accent-soft items-center justify-center">
                        <Smile size={24} color={accent} />
                      </View>
                      <Typography weight="semibold" align="center">{t("stickers.emptyTitle")}</Typography>
                      <Typography type="body-sm" color="muted" align="center">{t("stickers.emptyHint")}</Typography>
                      <Button size="sm" variant="secondary" onPress={() => void handleUploadSticker()} isDisabled={uploading}>
                        {t("stickers.upload")}
                      </Button>
                    </View>
                  ) : (
                    <View className="gap-2">
                      <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-1">
                        {t("stickers.collection")}
                      </Typography>
                      <View className="flex-row flex-wrap gap-2.5">
                        {orderedStickers.map((st) => (
                          <AnimatedPressable
                            key={st.id}
                            scaleTo={0.92}
                            haptic="tap"
                            onPress={() => void pickSticker(st)}
                            onLongPress={() => handleStickerLongPress(st)}
                            className="relative rounded-2xl bg-surface border border-border items-center justify-center p-2"
                            style={{ width: "22.5%", aspectRatio: 1 }}
                          >
                            {st.url ? (
                              <Image source={{ uri: st.url }} style={{ width: "100%", height: "100%" }} contentFit="contain" autoplay />
                            ) : null}
                            {st.is_favorite && (
                              <View className="absolute top-1 right-1 rounded-full bg-background/80 p-0.5">
                                <Star size={11} color="#F59E0B" fill="#F59E0B" />
                              </View>
                            )}
                          </AnimatedPressable>
                        ))}
                      </View>
                    </View>
                  )}
                </ScrollView>
              )
            ) : !giphyReady ? (
              <View className="flex-1 items-center justify-center px-8 gap-2.5">
                <View className="w-12 h-12 rounded-2xl bg-accent-soft items-center justify-center">
                  <Sparkles size={24} color={accent} />
                </View>
                <Typography weight="semibold" align="center">{t("stickers.giphyNotConfiguredTitle")}</Typography>
                <Typography type="body-sm" color="muted" align="center">
                  {t("stickers.giphyNotConfiguredHint")}
                </Typography>
              </View>
            ) : loadingGifs && gifs.length === 0 ? (
              <View className="flex-1 items-center justify-center">
                <Spinner />
              </View>
            ) : gifError ? (
              <View className="flex-1 items-center justify-center px-8">
                <Typography color="muted" align="center">{t("stickers.giphyError")}</Typography>
              </View>
            ) : (
              <FlatList
                data={gifs}
                numColumns={2}
                keyExtractor={(g) => g.id}
                keyboardShouldPersistTaps="handled"
                columnWrapperStyle={{ gap: 10 }}
                contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: Math.max(insets.bottom, 16) + 12 }}
                ListEmptyComponent={
                  <View className="items-center justify-center py-14 px-8">
                    <Typography color="muted" align="center">{t("stickers.noGifs")}</Typography>
                  </View>
                }
                renderItem={({ item }) => (
                  <AnimatedPressable
                    scaleTo={0.96}
                    haptic="tap"
                    onPress={() => void pickGif(item)}
                    className="flex-1 overflow-hidden rounded-2xl bg-surface border border-border"
                    style={{ height: 120 }}
                  >
                    <Image
                      source={{ uri: item.previewUrl }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                      autoplay
                    />
                  </AnimatedPressable>
                )}
              />
            )}
    </>
  );

  if (isDocked) {
    return (
      <Animated.View
        style={dockedStyle}
        className="w-full overflow-hidden rounded-t-[24px] bg-background border-t border-x border-border"
      >
        {sheetContent}
      </Animated.View>
    );
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => close()}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        {/* Dimmed translucent backdrop — chat remains visible above */}
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          {Platform.OS === "ios" ? (
            <BlurView intensity={24} tint={isLight ? "light" : "dark"} style={StyleSheet.absoluteFill} />
          ) : null}
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: isLight ? "rgba(26, 26, 46, 0.24)" : "rgba(7, 9, 18, 0.56)" },
            ]}
          />
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} accessibilityLabel={t("common.close")} />
        </Animated.View>

        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1 justify-end"
          pointerEvents="box-none"
        >
          <Animated.View
            style={sheetStyle}
            className="w-full overflow-hidden rounded-t-[28px] bg-background border-t border-x border-border shadow-overlay"
          >
            {sheetContent}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}
