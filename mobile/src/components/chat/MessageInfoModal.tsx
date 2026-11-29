import { Image } from "expo-image";
import { Spinner, Typography, useThemeColor } from "heroui-native";
import { Check, CheckCheck, Clock, X } from "lucide-react-native";
import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import GlassView from "@/components/GlassView";
import { initials, messageSummary } from "@/lib/conversationDisplay";
import { messagesApi, type MessageInfoReceipt, type MessageInfoResponse } from "@/lib/endpoints";
import { userColor } from "@/lib/userColor";
import type { ChatMessage } from "@/stores/chatStore";

interface Props {
  message: ChatMessage | null;
  onClose: () => void;
}

function formatDateTime(iso: string | null | undefined, locale: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(locale, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ReceiptRow({
  item,
  timestamp,
  locale,
}: {
  item: MessageInfoReceipt;
  timestamp: string | null;
  locale: string;
}): JSX.Element {
  const name = item.display_name || item.username || "?";
  return (
    <View className="flex-row items-center gap-3 py-2.5 px-3 border-b border-separator last:border-b-0">
      <View
        className="w-9 h-9 rounded-full overflow-hidden items-center justify-center"
        style={{ backgroundColor: userColor(item.user_id) }}
      >
        <Typography className="text-white text-[13px] font-semibold">{initials(name)}</Typography>
        {item.avatar_url ? <Image source={{ uri: item.avatar_url }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      </View>
      <View className="flex-1 min-w-0">
        <Typography weight="medium" truncate>{name}</Typography>
        {item.username ? (
          <Typography type="body-xs" color="muted" truncate>@{item.username}</Typography>
        ) : null}
      </View>
      <Typography type="body-xs" color="muted">
        {timestamp ? formatDateTime(timestamp, locale) : "—"}
      </Typography>
    </View>
  );
}

export default function MessageInfoModal({ message, onClose }: Props): JSX.Element {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const [foreground, muted] = useThemeColor(["foreground", "muted"]);
  const [info, setInfo] = useState<MessageInfoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  const [prevMessageId, setPrevMessageId] = useState<string | null>(message?.id ?? null);
  const currentMessageId = message?.id ?? null;
  if (currentMessageId !== prevMessageId) {
    setPrevMessageId(currentMessageId);
    setInfo(null);
    setError(false);
    setLoading(!!currentMessageId);
  }

  useEffect(() => {
    if (!currentMessageId) return;
    let alive = true;
    messagesApi
      .getInfo(currentMessageId)
      .then(({ data }) => {
        if (alive) setInfo(data);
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
  }, [currentMessageId]);

  const readList = (info?.receipts ?? []).filter((r) => !!r.read_at);
  const deliveredList = (info?.receipts ?? []).filter((r) => !r.read_at && !!r.delivered_at);
  const pendingList = (info?.receipts ?? []).filter((r) => !r.read_at && !r.delivered_at);

  return (
    <Modal
      visible={!!message}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <CanvasBackground>
        <GlassView className="border-x-0 border-t-0" style={{ paddingTop: insets.top }}>
          <View className="flex-row items-center justify-between px-3 py-2.5">
            <Typography className="font-display text-[19px] text-foreground">
              {t("chat.messageInfoTitle")}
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
        </GlassView>

        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 16, paddingBottom: Math.max(insets.bottom, 16) + 16, gap: 16 }}
        >
          {message && (
            <View className="rounded-2xl bg-surface border border-border p-3.5 gap-2">
              <Typography type="body-sm" className="text-foreground" numberOfLines={4}>
                {messageSummary(message.type, message.body, t)}
              </Typography>
              <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1 pt-1 border-t border-separator">
                <View className="flex-row items-center gap-1.5">
                  <Clock size={12} color={muted} />
                  <Typography type="body-xs" color="muted">
                    {t("chat.infoSentAt")}: {formatDateTime(info?.sent_at ?? message.sent_at, i18n.language)}
                  </Typography>
                </View>
                {(info?.is_edited || message.is_edited) && (
                  <Typography type="body-xs" color="muted">
                    {t("chat.infoEditedAt")}: {formatDateTime(info?.edited_at ?? message.edited_at, i18n.language)}
                  </Typography>
                )}
              </View>
            </View>
          )}

          {loading ? (
            <View className="py-12 items-center">
              <Spinner />
            </View>
          ) : error ? (
            <View className="rounded-2xl bg-danger-soft px-4 py-3">
              <Typography type="body-sm" className="text-danger">{t("chat.actionError")}</Typography>
            </View>
          ) : (
            <>
              <View className="rounded-2xl bg-surface border border-border overflow-hidden">
                <View className="flex-row items-center justify-between px-3.5 py-2.5 border-b border-separator bg-surface-secondary">
                  <View className="flex-row items-center gap-2">
                    <CheckCheck size={16} color="#38BDF8" />
                    <Typography type="body-sm" weight="semibold">{t("chat.infoReadBy")}</Typography>
                  </View>
                  <Typography type="body-xs" color="muted">{readList.length}</Typography>
                </View>
                {readList.length === 0 ? (
                  <Typography type="body-xs" color="muted" className="px-3.5 py-3">
                    {t("chat.infoNobodyYet")}
                  </Typography>
                ) : (
                  readList.map((r) => (
                    <ReceiptRow key={r.user_id} item={r} timestamp={r.read_at} locale={i18n.language} />
                  ))
                )}
              </View>

              <View className="rounded-2xl bg-surface border border-border overflow-hidden">
                <View className="flex-row items-center justify-between px-3.5 py-2.5 border-b border-separator bg-surface-secondary">
                  <View className="flex-row items-center gap-2">
                    <CheckCheck size={16} color={muted} />
                    <Typography type="body-sm" weight="semibold">{t("chat.infoDeliveredTo")}</Typography>
                  </View>
                  <Typography type="body-xs" color="muted">{deliveredList.length}</Typography>
                </View>
                {deliveredList.length === 0 ? (
                  <Typography type="body-xs" color="muted" className="px-3.5 py-3">
                    {t("chat.infoNobodyYet")}
                  </Typography>
                ) : (
                  deliveredList.map((r) => (
                    <ReceiptRow key={r.user_id} item={r} timestamp={r.delivered_at} locale={i18n.language} />
                  ))
                )}
              </View>

              {pendingList.length > 0 && (
                <View className="rounded-2xl bg-surface border border-border overflow-hidden">
                  <View className="flex-row items-center justify-between px-3.5 py-2.5 border-b border-separator bg-surface-secondary">
                    <View className="flex-row items-center gap-2">
                      <Check size={15} color={muted} />
                      <Typography type="body-sm" weight="semibold">{t("chat.infoPending")}</Typography>
                    </View>
                    <Typography type="body-xs" color="muted">{pendingList.length}</Typography>
                  </View>
                  {pendingList.map((r) => (
                    <ReceiptRow key={r.user_id} item={r} timestamp={null} locale={i18n.language} />
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>
      </CanvasBackground>
    </Modal>
  );
}
