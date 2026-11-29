import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { Spinner, Typography, useThemeColor } from "heroui-native";
import { ChevronRight, Hash, Users } from "lucide-react-native";
import { useEffect, useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import type { RelationshipEntry } from "@shared/types/relationship";
import type { UserResponse } from "@shared/types/user";
import CanvasPanel from "@/components/CanvasPanel";
import { useTabBarSpace } from "@/components/FloatingTabBar";
import ScreenHeader from "@/components/ScreenHeader";
import SearchField from "@/components/SearchField";
import Shimmer from "@/components/Shimmer";
import UserRow from "@/components/UserRow";
import { relationshipsApi, usersApi } from "@/lib/endpoints";
import { haptics } from "@/lib/haptics";
import { useDebounced } from "@/lib/useDebounced";
import { useAuthStore } from "@/stores/authStore";
import { useChatStore } from "@/stores/chatStore";

interface Person {
  id: string;
  name: string;
  subtitle: string | null;
  avatarUrl: string | null;
  presence: string | null;
}

function fromUser(u: UserResponse): Person {
  return {
    id: u.id,
    name: u.display_name || u.username,
    subtitle: [u.job_title, u.department].filter(Boolean).join(" · ") || `@${u.username}`,
    avatarUrl: u.avatar_url ?? null,
    presence: u.presence,
  };
}

function fromContact(c: RelationshipEntry): Person {
  return {
    id: c.target_user_id,
    name: c.alias || c.display_name || c.username,
    subtitle: c.department || `@${c.username}`,
    avatarUrl: c.avatar_url ?? null,
    presence: c.presence,
  };
}

function QuickAction({ icon, label, onPress }: { icon: ReactNode; label: string; onPress: () => void }): JSX.Element {
  const muted = useThemeColor("muted");
  return (
    <Pressable onPress={onPress} className="flex-row items-center gap-3 px-4 py-3 active:bg-surface-secondary">
      <View className="w-10 h-10 rounded-2xl bg-accent-soft items-center justify-center">{icon}</View>
      <Typography weight="semibold" className="flex-1 text-foreground">
        {label}
      </Typography>
      <ChevronRight size={18} color={muted} />
    </Pressable>
  );
}

export default function ContactsScreen(): JSX.Element {
  const { t } = useTranslation();
  const accent = useThemeColor("accent");
  const tabSpace = useTabBarSpace();
  const myId = useAuthStore((s) => s.user?.id);
  const createConversation = useChatStore((s) => s.createConversation);
  const onlineUsers = useChatStore((s) => s.onlineUsers);

  const [query, setQuery] = useState("");
  const search = useDebounced(query.trim(), 300);
  const [contacts, setContacts] = useState<Person[] | null>(null);
  const [results, setResults] = useState<Person[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    relationshipsApi
      .getContacts()
      .then(({ data }) => setContacts(data.map(fromContact)))
      .catch(() => setContacts([]));
  }, []);

  useEffect(() => {
    if (search.length < 2) return;
    let alive = true;
    // Búsqueda en curso: se marca acá porque depende del valor debounced, no de un evento.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearching(true);
    usersApi
      .search(search)
      .then(({ data }) => alive && setResults(data.filter((u) => u.id !== myId).map(fromUser)))
      .catch(() => alive && setResults([]))
      .finally(() => alive && setSearching(false));
    return () => {
      alive = false;
    };
  }, [search, myId]);

  const openChat = async (person: Person) => {
    if (opening) return;
    haptics.tap();
    setOpening(person.id);
    setError(false);
    try {
      const id = await createConversation({ type: "direct", member_ids: [person.id] });
      router.push(`/chat/${id}`);
    } catch {
      setError(true);
    } finally {
      setOpening(null);
    }
  };

  const showingSearch = search.length >= 2;
  const list = showingSearch ? results : contacts;

  return (
    <View className="flex-1">
      <ScreenHeader title={t("tabs.contacts")} />
      <View className="px-4 pb-2">
        <SearchField value={query} onChangeText={setQuery} placeholder={t("contacts.search")} />
      </View>

      <FlashList
        data={list ?? []}
        extraData={onlineUsers}
        keyExtractor={(p) => p.id}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: tabSpace }}
        ListHeaderComponent={
          <View className="gap-3 pt-2 pb-1">
            {!showingSearch && (
              <CanvasPanel clip className="py-1" style={{ marginHorizontal: 16 }}>
                <QuickAction icon={<Users size={20} color={accent} />} label={t("contacts.newGroup")} onPress={() => router.push("/new-group")} />
                <QuickAction icon={<Hash size={20} color={accent} />} label={t("contacts.exploreChannels")} onPress={() => router.push("/channels")} />
              </CanvasPanel>
            )}
            {error && (
              <Typography type="body-sm" className="text-danger px-5">
                {t("contacts.openError")}
              </Typography>
            )}
            <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-5 pt-2">
              {showingSearch ? t("contacts.results") : t("contacts.myContacts")}
            </Typography>
          </View>
        }
        renderItem={({ item }) => (
          <UserRow
            name={item.name}
            subtitle={item.subtitle}
            avatarUrl={item.avatarUrl}
            presence={onlineUsers[item.id] ?? item.presence}
            onPress={() => void openChat(item)}
            right={opening === item.id ? <Spinner size="sm" /> : undefined}
          />
        )}
        ListEmptyComponent={
          list === null || searching ? (
            <View className="px-4 py-3 gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <View key={i} className="flex-row items-center gap-3 py-2.5 px-2" style={{ opacity: 1 - i * 0.14 }}>
                  <Shimmer className="w-11 h-11 rounded-full" />
                  <View className="flex-1 gap-2">
                    <Shimmer className="h-3.5 w-32 rounded-full" />
                    <Shimmer className="h-3 w-24 rounded-full" />
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Typography color="muted" align="center" className="px-8 py-10">
              {showingSearch ? t("contacts.noResults") : t("contacts.empty")}
            </Typography>
          )
        }
      />
    </View>
  );
}
