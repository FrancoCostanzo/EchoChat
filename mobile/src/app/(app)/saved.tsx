import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { Button, Spinner, Typography, useThemeColor } from "heroui-native";
import { Bookmark, BookmarkMinus, MessageCircle } from "lucide-react-native";
import { useCallback, useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Alert, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { SavedMessageResponse } from "@shared/types/message";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import StackHeader from "@/components/StackHeader";
import { messageSummary } from "@/lib/conversationDisplay";
import { formatListTime } from "@/lib/dates";
import { messagesApi } from "@/lib/endpoints";
import { haptics } from "@/lib/haptics";

const PAGE_SIZE = 40;

export default function SavedMessagesScreen(): JSX.Element {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const [accent, danger] = useThemeColor(["accent", "danger"]);

  const [items, setItems] = useState<SavedMessageResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(false);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(false);
    try {
      const { data } = await messagesApi.listSaved(PAGE_SIZE, 0);
      setItems(data);
      setHasMore(data.length >= PAGE_SIZE);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    messagesApi
      .listSaved(PAGE_SIZE, 0)
      .then(({ data }) => {
        if (!alive) return;
        setItems(data);
        setHasMore(data.length >= PAGE_SIZE);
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
  }, []);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const { data } = await messagesApi.listSaved(PAGE_SIZE, items.length);
      setItems((prev) => {
        const known = new Set(prev.map((m) => m.id));
        return [...prev, ...data.filter((m) => !known.has(m.id))];
      });
      setHasMore(data.length >= PAGE_SIZE);
    } catch {
      // ignore load-more failure
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, items.length]);

  const handleUnsave = (item: SavedMessageResponse) => {
    haptics.tap();
    setItems((prev) => prev.filter((m) => m.id !== item.id));
    void messagesApi.unsave(item.id).catch(() => {
      setItems((prev) => [item, ...prev]);
      Alert.alert(t("chat.actionError"));
    });
  };

  return (
    <CanvasBackground>
      <StackHeader title={t("saved.title")} />

      {loading && items.length === 0 ? (
        <View className="flex-1 items-center justify-center">
          <Spinner />
        </View>
      ) : error && items.length === 0 ? (
        <View className="flex-1 items-center justify-center gap-3 px-6">
          <Typography color="muted" align="center">{t("saved.loadError")}</Typography>
          <Button variant="secondary" onPress={() => void load(false)}>{t("common.retry")}</Button>
        </View>
      ) : (
        <FlashList
          data={items}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load(true)}
              tintColor={accent}
              colors={[accent]}
            />
          }
          onEndReached={() => void loadMore()}
          onEndReachedThreshold={0.4}
          contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16) + 16 }}
          ListFooterComponent={
            loadingMore ? (
              <View className="py-4 items-center">
                <Spinner size="sm" />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View className="items-center justify-center px-8 py-24 gap-3">
              <View className="w-14 h-14 rounded-2xl bg-accent-soft items-center justify-center">
                <Bookmark size={26} color={accent} />
              </View>
              <Typography weight="semibold" align="center">{t("saved.emptyTitle")}</Typography>
              <Typography type="body-sm" color="muted" align="center">
                {t("saved.emptyHint")}
              </Typography>
            </View>
          }
          renderItem={({ item }) => {
            const sender = item.sender_display_name || item.sender_username || "";
            const convTitle = item.conversation_name || sender || t("chats.untitled");
            return (
              <AnimatedPressable
                scaleTo={0.985}
                haptic="tap"
                onPress={() => router.push({ pathname: "/chat/[id]", params: { id: item.conversation_id } })}
                className="mb-3 rounded-2xl bg-surface border border-border p-3.5 gap-2"
              >
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
                    <MessageCircle size={13} color={accent} />
                    <Typography type="body-xs" weight="semibold" className="text-accent" truncate>
                      {convTitle}
                    </Typography>
                  </View>
                  <Typography type="body-xs" color="muted">
                    {formatListTime(item.sent_at ?? item.saved_at, t, i18n.language)}
                  </Typography>
                </View>

                {sender ? (
                  <Typography type="body-xs" weight="medium" color="muted" truncate>
                    {sender}
                  </Typography>
                ) : null}

                <Typography type="body-sm" className="text-foreground" numberOfLines={4}>
                  {messageSummary(item.type, item.body, t)}
                </Typography>

                {item.saved_note ? (
                  <View className="rounded-xl bg-surface-secondary px-2.5 py-1.5">
                    <Typography type="body-xs" color="muted" numberOfLines={2}>
                      {item.saved_note}
                    </Typography>
                  </View>
                ) : null}

                <View className="flex-row items-center justify-end pt-1 border-t border-separator">
                  <AnimatedPressable
                    scaleTo={0.92}
                    haptic="tap"
                    hitSlop={8}
                    onPress={() => handleUnsave(item)}
                    className="flex-row items-center gap-1 px-2 py-1 rounded-lg active:bg-danger-soft"
                    accessibilityLabel={t("chat.unsave")}
                  >
                    <BookmarkMinus size={14} color={danger} />
                    <Typography type="body-xs" weight="medium" className="text-danger">
                      {t("chat.unsave")}
                    </Typography>
                  </AnimatedPressable>
                </View>
              </AnimatedPressable>
            );
          }}
        />
      )}
    </CanvasBackground>
  );
}
