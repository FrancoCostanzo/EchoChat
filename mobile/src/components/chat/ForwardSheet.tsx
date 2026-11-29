import { Button, Spinner, Typography, useThemeColor } from "heroui-native";
import { X } from "lucide-react-native";
import { useMemo, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Modal, Platform, Pressable, StatusBar, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CanvasBackground from "@/components/CanvasBackground";
import SearchField from "@/components/SearchField";
import UserRow from "@/components/UserRow";
import { conversationAvatarUrl, conversationName, messageSummary } from "@/lib/conversationDisplay";
import { haptics } from "@/lib/haptics";
import { useChatStore, type ChatMessage } from "@/stores/chatStore";

/** Igual que la web (ForwardModal): un mismo mensaje a varios chats de una vez. */
const MAX_TARGETS = 10;

interface Props {
  message: ChatMessage | null;
  onClose: () => void;
}

/** Elegir a qué chats reenviar un mensaje. */
export default function ForwardSheet({ message, onClose }: Props): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // Dentro de un Modal el inset de arriba llega en 0 en Android: se usa la barra de estado.
  const topInset = Math.max(insets.top, Platform.OS === "android" ? (StatusBar.currentHeight ?? 0) : 0);
  const [muted, accentForeground] = useThemeColor(["muted", "accent-foreground"]);
  const conversations = useChatStore((s) => s.conversations);
  const forwardMessage = useChatStore((s) => s.forwardMessage);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Los canales de sólo lectura no aceptan mensajes de cualquiera: se dejan afuera.
    return conversations.filter((c) => !c.is_read_only && (!q || conversationName(c, t).toLowerCase().includes(q)));
  }, [conversations, query, t]);

  const close = () => {
    setSelected([]);
    setQuery("");
    setError(false);
    onClose();
  };

  const toggle = (id: string) => {
    haptics.tap();
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= MAX_TARGETS ? prev : [...prev, id],
    );
  };

  const send = async () => {
    if (!message || !selected.length) return;
    setSending(true);
    setError(false);
    try {
      await forwardMessage(message, selected);
      haptics.success();
      close();
    } catch {
      setError(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={!!message} animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <CanvasBackground>
        <View className="flex-row items-center gap-2 px-3 pb-2" style={{ paddingTop: topInset + 10 }}>
          <Pressable onPress={close} hitSlop={10} className="w-10 h-10 items-center justify-center rounded-full" accessibilityLabel={t("common.cancel")}>
            <X size={22} color={muted} />
          </Pressable>
          <View className="flex-1">
            <Typography className="font-display text-[20px] text-foreground">{t("forward.title")}</Typography>
            <Typography type="body-xs" color="muted" truncate>
              {message ? messageSummary(message.type, message.body, t) : ""}
            </Typography>
          </View>
        </View>
        <View className="px-4 pb-2">
          <SearchField value={query} onChangeText={setQuery} placeholder={t("chats.search")} />
        </View>
        <FlatList
          data={visible}
          keyExtractor={(c) => c.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={({ item }) => (
            <UserRow
              name={conversationName(item, t)}
              subtitle={t(`conversationTypes.${item.type}`, { defaultValue: item.type })}
              avatarUrl={conversationAvatarUrl(item)}
              kind={item.type}
              selected={selected.includes(item.id)}
              onPress={() => toggle(item.id)}
            />
          )}
          ListEmptyComponent={
            <Typography color="muted" align="center" className="px-8 py-10">
              {t("chats.noResults")}
            </Typography>
          }
        />
        <View className="px-4 pt-2 gap-2" style={{ paddingBottom: insets.bottom + 12 }}>
          {error && (
            <Typography type="body-sm" className="text-danger">
              {t("forward.error")}
            </Typography>
          )}
          <Button size="lg" onPress={() => void send()} isDisabled={!selected.length || sending}>
            {sending ? <Spinner size="sm" color={accentForeground} /> : t("forward.send", { count: selected.length })}
          </Button>
        </View>
      </CanvasBackground>
    </Modal>
  );
}
