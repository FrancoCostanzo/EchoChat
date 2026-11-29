import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { Button, Chip, Spinner, Typography, useThemeColor } from "heroui-native";
import { BadgeCheck, Hash } from "lucide-react-native";
import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ChannelResponse } from "@shared/types/channel";
import CanvasBackground from "@/components/CanvasBackground";
import CanvasPanel from "@/components/CanvasPanel";
import SearchField from "@/components/SearchField";
import Shimmer from "@/components/Shimmer";
import StackHeader from "@/components/StackHeader";
import { channelsApi } from "@/lib/endpoints";
import { haptics } from "@/lib/haptics";
import { useDebounced } from "@/lib/useDebounced";
import { useChatStore } from "@/stores/chatStore";

/** Explorar canales públicos y unirse (o pedir acceso si el canal es con aprobación). */
export default function ChannelsScreen(): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [accent, success] = useThemeColor(["accent", "success"]);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim(), 300);
  const [channels, setChannels] = useState<ChannelResponse[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    channelsApi
      .discover(search || undefined)
      .then(({ data }) => alive && setChannels(data))
      .catch(() => alive && setChannels([]));
    return () => {
      alive = false;
    };
  }, [search]);

  const join = async (channel: ChannelResponse) => {
    if (channel.is_member) {
      router.push(`/chat/${channel.id}`);
      return;
    }
    setBusy(channel.id);
    setError(false);
    try {
      await channelsApi.join(channel.id);
      haptics.success();
      if (channel.join_mode === "open") {
        await loadConversations();
        router.push(`/chat/${channel.id}`);
      }
      setChannels((prev) =>
        prev?.map((c) =>
          c.id === channel.id
            ? channel.join_mode === "open"
              ? { ...c, is_member: true, member_count: c.member_count + 1 }
              : { ...c, has_pending_request: true }
            : c,
        ) ?? null,
      );
    } catch {
      haptics.error();
      setError(true);
    } finally {
      setBusy(null);
    }
  };

  const renderItem = ({ item }: { item: ChannelResponse }) => {
    const label = item.is_member
      ? t("channels.open")
      : item.has_pending_request
        ? t("channels.pending")
        : item.join_mode === "open"
          ? t("channels.join")
          : t("channels.request");
    return (
      <CanvasPanel className="mx-4 mb-3 p-4 gap-3">
        <View className="flex-row items-center gap-3">
          <View className="w-11 h-11 rounded-2xl bg-accent-soft items-center justify-center">
            <Hash size={22} color={accent} />
          </View>
          <View className="flex-1">
            <View className="flex-row items-center gap-1.5">
              <Typography weight="bold" className="text-foreground flex-shrink" truncate>
                {item.name}
              </Typography>
              {item.is_official && <BadgeCheck size={16} color={success} />}
            </View>
            <Typography type="body-xs" color="muted">
              {t("chat.members", { count: item.member_count })}
              {item.category ? ` · ${item.category}` : ""}
            </Typography>
          </View>
          <Button
            size="sm"
            variant={item.is_member ? "secondary" : "primary"}
            isDisabled={busy === item.id || (!!item.has_pending_request && !item.is_member)}
            onPress={() => void join(item)}
          >
            {busy === item.id ? <Spinner size="sm" /> : label}
          </Button>
        </View>
        {item.description || item.topic ? (
          <Typography type="body-sm" color="muted" numberOfLines={3}>
            {item.description || item.topic}
          </Typography>
        ) : null}
        {item.join_mode !== "open" && !item.is_member && (
          <Chip size="sm" variant="soft" color="warning" className="self-start">
            {t("channels.approval")}
          </Chip>
        )}
      </CanvasPanel>
    );
  };

  return (
    <CanvasBackground>
      <StackHeader title={t("contacts.exploreChannels")} />
      <View className="px-4 pb-3">
        <SearchField value={query} onChangeText={setQuery} placeholder={t("channels.search")} />
        {error && (
          <Typography type="body-sm" className="text-danger pt-2">
            {t("channels.error")}
          </Typography>
        )}
      </View>
      <FlashList
        data={channels ?? []}
        keyExtractor={(c) => c.id}
        renderItem={renderItem}
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListEmptyComponent={
          channels === null ? (
            <View className="px-4 gap-3 pt-1">
              {Array.from({ length: 4 }).map((_, i) => (
                <CanvasPanel key={i} className="p-4 gap-3" style={{ opacity: 1 - i * 0.16 }}>
                  <View className="flex-row items-center gap-3">
                    <Shimmer className="w-11 h-11 rounded-2xl" />
                    <View className="flex-1 gap-2">
                      <Shimmer className="h-3.5 w-32 rounded-full" />
                      <Shimmer className="h-3 w-24 rounded-full" />
                    </View>
                  </View>
                  <Shimmer className="h-3 w-4/5 rounded-full" />
                </CanvasPanel>
              ))}
            </View>
          ) : (
            <Typography color="muted" align="center" className="px-8 py-10">
              {t("channels.empty")}
            </Typography>
          )
        }
      />
    </CanvasBackground>
  );
}
