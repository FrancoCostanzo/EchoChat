import { FlashList } from "@shopify/flash-list";
import { Spinner, Typography, useThemeColor } from "heroui-native";
import { Search, X } from "lucide-react-native";
import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MessageResponse } from "@shared/types/message";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import GlassView from "@/components/GlassView";
import SearchField from "@/components/SearchField";
import { messageSummary } from "@/lib/conversationDisplay";
import { formatListTime } from "@/lib/dates";
import { messagesApi } from "@/lib/endpoints";

interface Props {
  visible: boolean;
  conversationId: string;
  onClose: () => void;
  onSelectMessage: (message: MessageResponse) => void;
}

export default function MessageSearchModal({
  visible,
  conversationId,
  onClose,
  onSelectMessage,
}: Props): JSX.Element {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const [foreground, accent] = useThemeColor(["foreground", "accent"]);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MessageResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState(false);

  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      setQuery("");
      setResults([]);
      setSearched(false);
      setError(false);
      setLoading(false);
    }
  }

  const handleQueryChange = (next: string) => {
    setQuery(next);
    if (next.trim().length < 2) {
      setResults([]);
      setSearched(false);
      setError(false);
      setLoading(false);
    } else {
      setLoading(true);
      setError(false);
    }
  };

  useEffect(() => {
    if (!visible) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) return;

    let alive = true;
    const timer = setTimeout(() => {
      messagesApi
        .search(conversationId, trimmed, 30)
        .then(({ data }) => {
          if (!alive) return;
          setResults(data);
          setSearched(true);
        })
        .catch(() => {
          if (!alive) return;
          setError(true);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 300);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [visible, conversationId, query]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <CanvasBackground>
        <GlassView className="border-x-0 border-t-0" style={{ paddingTop: insets.top }}>
          <View className="flex-row items-center justify-between px-3 py-2.5">
            <Typography className="font-display text-[19px] text-foreground">
              {t("chat.searchInChat")}
            </Typography>
            <AnimatedPressable
              scaleTo={0.9}
              haptic="tap"
              onPress={onClose}
              hitSlop={8}
              className="w-9 h-9 rounded-full items-center justify-center active:bg-surface-secondary"
              accessibilityLabel={t("common.close")}
            >
              <X size={20} color={foreground} />
            </AnimatedPressable>
          </View>
          <View className="px-3 pb-3">
            <SearchField
              value={query}
              onChangeText={handleQueryChange}
              placeholder={t("chat.searchPlaceholder")}
              autoFocus
            />
          </View>
        </GlassView>

        {loading ? (
          <View className="flex-1 items-center justify-center">
            <Spinner />
          </View>
        ) : error ? (
          <View className="flex-1 items-center justify-center px-8">
            <Typography color="muted" align="center">{t("chat.actionError")}</Typography>
          </View>
        ) : !searched ? (
          <View className="flex-1 items-center justify-center px-8 gap-3">
            <View className="w-12 h-12 rounded-2xl bg-accent-soft items-center justify-center">
              <Search size={22} color={accent} />
            </View>
            <Typography type="body-sm" color="muted" align="center">
              {t("chat.searchMinHint")}
            </Typography>
          </View>
        ) : (
          <FlashList
            data={results}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16) + 16 }}
            ListEmptyComponent={
              <View className="items-center justify-center py-20 px-8">
                <Typography color="muted" align="center">{t("chat.searchNoResults")}</Typography>
              </View>
            }
            renderItem={({ item }) => {
              const sender = item.sender_display_name || item.sender_username || "?";
              return (
                <AnimatedPressable
                  scaleTo={0.985}
                  haptic="tap"
                  onPress={() => {
                    onClose();
                    onSelectMessage(item);
                  }}
                  className="mb-2.5 rounded-2xl bg-surface border border-border p-3.5 gap-1.5"
                >
                  <View className="flex-row items-center justify-between gap-2">
                    <Typography type="body-xs" weight="semibold" className="text-accent" truncate>
                      {sender}
                    </Typography>
                    <Typography type="body-xs" color="muted">
                      {formatListTime(item.sent_at, t, i18n.language)}
                    </Typography>
                  </View>
                  <Typography type="body-sm" className="text-foreground" numberOfLines={3}>
                    {messageSummary(item.type, item.body, t)}
                  </Typography>
                </AnimatedPressable>
              );
            }}
          />
        )}
      </CanvasBackground>
    </Modal>
  );
}
