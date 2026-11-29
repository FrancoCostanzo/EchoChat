import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { Button, Input, Label, Spinner, TextField, Typography, useThemeColor } from "heroui-native";
import { X } from "lucide-react-native";
import { useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import Animated, { LinearTransition, ZoomIn, ZoomOut, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { UserResponse } from "@shared/types/user";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import ConversationAvatar from "@/components/ConversationAvatar";
import SearchField from "@/components/SearchField";
import StackHeader from "@/components/StackHeader";
import UserRow from "@/components/UserRow";
import { relationshipsApi, usersApi } from "@/lib/endpoints";
import { haptics } from "@/lib/haptics";
import { useDebounced } from "@/lib/useDebounced";
import { useAuthStore } from "@/stores/authStore";
import { useChatStore } from "@/stores/chatStore";

interface Candidate {
  id: string;
  name: string;
  subtitle: string;
  avatarUrl: string | null;
}

const fromUser = (u: UserResponse): Candidate => ({
  id: u.id,
  name: u.display_name || u.username,
  subtitle: `@${u.username}`,
  avatarUrl: u.avatar_url ?? null,
});

/** Crear grupo: elegir miembros (contactos o búsqueda) y ponerle nombre. */
export default function NewGroupScreen(): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [muted, accentForeground] = useThemeColor(["muted", "accent-foreground"]);
  const myId = useAuthStore((s) => s.user?.id);
  const createConversation = useChatStore((s) => s.createConversation);

  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim(), 300);
  const [contacts, setContacts] = useState<Candidate[]>([]);
  const [results, setResults] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Candidate[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    relationshipsApi
      .getContacts()
      .then(({ data }) =>
        setContacts(
          data.map((c) => ({
            id: c.target_user_id,
            name: c.alias || c.display_name || c.username,
            subtitle: `@${c.username}`,
            avatarUrl: c.avatar_url ?? null,
          })),
        ),
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (search.length < 2) return;
    let alive = true;
    usersApi
      .search(search)
      .then(({ data }) => alive && setResults(data.filter((u) => u.id !== myId).map(fromUser)))
      .catch(() => alive && setResults([]));
    return () => {
      alive = false;
    };
  }, [search, myId]);

  const candidates = search.length >= 2 ? results : contacts;
  const isSelected = (id: string) => selected.some((s) => s.id === id);
  const toggle = (c: Candidate) => {
    haptics.tap();
    setSelected((prev) => (prev.some((s) => s.id === c.id) ? prev.filter((s) => s.id !== c.id) : [...prev, c]));
  };

  const canCreate = name.trim().length > 0 && selected.length > 0 && !creating;

  const create = async () => {
    if (!canCreate) return;
    setCreating(true);
    setError(false);
    try {
      const id = await createConversation({ type: "group", name: name.trim(), member_ids: selected.map((s) => s.id) });
      haptics.success();
      router.replace(`/chat/${id}`);
    } catch {
      haptics.error();
      setError(true);
      setCreating(false);
    }
  };

  return (
    <CanvasBackground>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1">
        <StackHeader title={t("contacts.newGroup")} subtitle={t("newGroup.selected", { count: selected.length })} />

        <View className="px-4 gap-3 pb-2">
          <TextField isRequired>
            <Label>{t("newGroup.name")}</Label>
            <Input value={name} onChangeText={setName} placeholder={t("newGroup.namePlaceholder")} maxLength={100} />
          </TextField>

          {selected.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 py-1">
              {selected.map((s) => (
                <Animated.View
                  key={s.id}
                  entering={reducedMotion ? undefined : ZoomIn.springify().damping(18)}
                  exiting={reducedMotion ? undefined : ZoomOut.duration(120)}
                  layout={reducedMotion ? undefined : LinearTransition.springify().damping(20)}
                >
                  <AnimatedPressable scaleTo={0.92} onPress={() => toggle(s)} className="items-center w-16 gap-1" accessibilityLabel={s.name}>
                    <View>
                      <ConversationAvatar name={s.name} url={s.avatarUrl} />
                      <View className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-default border border-border items-center justify-center">
                        <X size={12} color={muted} />
                      </View>
                    </View>
                    <Typography type="body-xs" truncate className="text-foreground">
                      {s.name.split(" ")[0]}
                    </Typography>
                  </AnimatedPressable>
                </Animated.View>
              ))}
            </ScrollView>
          )}

          <SearchField value={query} onChangeText={setQuery} placeholder={t("contacts.search")} />
        </View>

        <FlashList
          data={candidates}
          keyExtractor={(c) => c.id}
          extraData={selected}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={({ item }) => (
            <UserRow name={item.name} subtitle={item.subtitle} avatarUrl={item.avatarUrl} selected={isSelected(item.id)} onPress={() => toggle(item)} />
          )}
          ListEmptyComponent={
            <Typography color="muted" align="center" className="px-8 py-10">
              {search.length >= 2 ? t("contacts.noResults") : t("newGroup.searchHint")}
            </Typography>
          }
        />

        <View className="px-4 pt-2 gap-2" style={{ paddingBottom: insets.bottom + 12 }}>
          {error && (
            <Typography type="body-sm" className="text-danger">
              {t("newGroup.error")}
            </Typography>
          )}
          <Button size="lg" onPress={create} isDisabled={!canCreate}>
            {creating ? <Spinner size="sm" color={accentForeground} /> : t("newGroup.create")}
          </Button>
        </View>
      </KeyboardAvoidingView>
    </CanvasBackground>
  );
}
