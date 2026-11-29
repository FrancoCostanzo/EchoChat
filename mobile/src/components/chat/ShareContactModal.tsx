import { FlashList } from "@shopify/flash-list";
import { Spinner, Typography, useThemeColor } from "heroui-native";
import { UserRound, X } from "lucide-react-native";
import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import GlassView from "@/components/GlassView";
import SearchField from "@/components/SearchField";
import UserRow from "@/components/UserRow";
import { relationshipsApi, usersApi } from "@/lib/endpoints";
import { haptics } from "@/lib/haptics";

export interface ShareableContact {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  presence?: string | null;
  department?: string | null;
  job_title?: string | null;
}

interface Props {
  visible: boolean;
  currentUserId: string | null;
  onClose: () => void;
  onSelect: (user: ShareableContact) => Promise<void>;
}

export default function ShareContactModal({ visible, currentUserId, onClose, onSelect }: Props): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [foreground, accent] = useThemeColor(["foreground", "accent"]);

  const [query, setQuery] = useState("");
  const [contacts, setContacts] = useState<ShareableContact[]>([]);
  const [results, setResults] = useState<ShareableContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      setQuery("");
      setResults([]);
      setSendingId(null);
      setLoading(false);
    } else {
      setLoading(true);
    }
  }

  const handleQueryChange = (next: string) => {
    setQuery(next);
    if (next.trim().length < 2) {
      setResults([]);
      setLoading(false);
    } else {
      setLoading(true);
    }
  };

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    relationshipsApi
      .getContacts()
      .then(({ data }) => {
        if (!alive) return;
        const mapped: ShareableContact[] = data
          .map((c) => ({
            id: c.id,
            username: c.username,
            display_name: c.display_name,
            avatar_url: c.avatar_url ?? null,
            presence: c.presence ?? "offline",
            department: c.department ?? null,
          }))
          .filter((u) => u.id !== currentUserId);
        setContacts(mapped);
      })
      .catch(() => {
        if (alive) setContacts([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [visible, currentUserId]);

  useEffect(() => {
    if (!visible) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    let alive = true;
    const timer = setTimeout(() => {
      usersApi
        .search(trimmed, 25)
        .then(({ data }) => {
          if (!alive) return;
          setResults(data.filter((u) => u.id !== currentUserId && u.status !== "deleted"));
        })
        .catch(() => {
          if (alive) setResults([]);
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [visible, query, currentUserId]);

  const isSearching = query.trim().length >= 2;
  const list = isSearching ? results : contacts;

  const handlePick = async (user: ShareableContact) => {
    if (sendingId) return;
    setSendingId(user.id);
    try {
      await onSelect(user);
      haptics.success();
      onClose();
    } catch {
      haptics.error();
      Alert.alert(t("chat.actionError"));
    } finally {
      setSendingId(null);
    }
  };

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
            <View className="flex-row items-center gap-2">
              <UserRound size={19} color={accent} />
              <Typography className="font-display text-[19px] text-foreground">
                {t("contactShare.pickTitle")}
              </Typography>
            </View>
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
              placeholder={t("contactShare.searchPlaceholder")}
            />
          </View>
        </GlassView>

        {loading && list.length === 0 ? (
          <View className="flex-1 items-center justify-center">
            <Spinner />
          </View>
        ) : (
          <FlashList
            data={list}
            keyExtractor={(u) => u.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 16) + 16 }}
            ListEmptyComponent={
              <View className="items-center justify-center py-20 px-8">
                <Typography color="muted" align="center">
                  {isSearching ? t("contacts.noResults") : t("contactShare.emptyHint")}
                </Typography>
              </View>
            }
            renderItem={({ item }) => (
              <UserRow
                name={item.display_name || item.username}
                subtitle={[item.job_title, item.department].filter(Boolean).join(" · ") || `@${item.username}`}
                avatarUrl={item.avatar_url}
                presence={item.presence}
                right={sendingId === item.id ? <Spinner size="sm" /> : undefined}
                onPress={() => void handlePick(item)}
              />
            )}
          />
        )}
      </CanvasBackground>
    </Modal>
  );
}
