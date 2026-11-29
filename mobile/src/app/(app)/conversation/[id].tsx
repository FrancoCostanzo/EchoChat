import { router, useLocalSearchParams } from "expo-router";
import { Button, Chip, Spinner, Switch, Typography, useThemeColor } from "heroui-native";
import { BellOff, LogOut, Pin } from "lucide-react-native";
import { useEffect, useState, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MemberResponse } from "@shared/types/conversation";
import CanvasBackground from "@/components/CanvasBackground";
import CanvasPanel from "@/components/CanvasPanel";
import ConversationAvatar from "@/components/ConversationAvatar";
import StackHeader from "@/components/StackHeader";
import UserRow from "@/components/UserRow";
import { conversationAvatarUrl, conversationName } from "@/lib/conversationDisplay";
import { haptics } from "@/lib/haptics";
import { useAuthStore } from "@/stores/authStore";
import { useChatStore } from "@/stores/chatStore";

const NO_MEMBERS: MemberResponse[] = [];

function ToggleRow({ icon, label, value, onChange }: { icon: ReactNode; label: string; value: boolean; onChange: (v: boolean) => void }): JSX.Element {
  return (
    <View className="flex-row items-center gap-3 px-4 py-3">
      {icon}
      <Typography weight="medium" className="flex-1 text-foreground">
        {label}
      </Typography>
      <Switch isSelected={value} onSelectedChange={onChange} />
    </View>
  );
}

/** Detalle de una conversación: identidad, preferencias del miembro, miembros y salir. */
export default function ConversationInfoScreen(): JSX.Element {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [foreground, danger] = useThemeColor(["foreground", "danger"]);
  const myId = useAuthStore((s) => s.user?.id);
  const conversation = useChatStore((s) => s.conversations.find((c) => c.id === id));
  const members = useChatStore((s) => s.members[id] ?? NO_MEMBERS);
  const onlineUsers = useChatStore((s) => s.onlineUsers);
  const { loadMembers, updateMemberPrefs, leaveConversation } = useChatStore.getState();
  const [error, setError] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const isDirect = conversation?.type === "direct";

  useEffect(() => {
    if (!isDirect) void loadMembers(id).catch(() => {});
  }, [id, isDirect, loadMembers]);

  if (!conversation) {
    return (
      <CanvasBackground>
        <StackHeader title="" />
        <View className="flex-1 items-center justify-center">
          <Spinner />
        </View>
      </CanvasBackground>
    );
  }

  const name = conversationName(conversation, t);
  const subtitle = isDirect
    ? conversation.other_username
      ? `@${conversation.other_username}`
      : null
    : t(`conversationTypes.${conversation.type}`, { defaultValue: conversation.type });

  const toggle = (patch: { is_muted?: boolean; is_pinned?: boolean }) => {
    haptics.tap();
    setError(false);
    updateMemberPrefs(id, patch).catch(() => setError(true));
  };

  const leave = () => {
    Alert.alert(t("info.leaveTitle"), t("info.leaveBody", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("info.leave"),
        style: "destructive",
        onPress: async () => {
          setLeaving(true);
          try {
            await leaveConversation(id);
            router.dismissTo("/");
          } catch {
            setError(true);
            setLeaving(false);
          }
        },
      },
    ]);
  };

  return (
    <CanvasBackground>
      <StackHeader title={t("info.title")} />
      <ScrollView contentContainerClassName="px-4 gap-4" contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <CanvasPanel elevation={2} className="items-center gap-2 px-5 py-6">
          <ConversationAvatar name={name} url={conversationAvatarUrl(conversation)} kind={conversation.type} size="lg" presence={isDirect ? conversation.member_presence : null} />
          <Typography className="font-display-semibold text-2xl text-foreground text-center">{name}</Typography>
          {subtitle ? (
            <Typography type="body-sm" color="muted">
              {subtitle}
            </Typography>
          ) : null}
          {isDirect && conversation.member_presence_message ? (
            <Chip size="sm" variant="soft" color="warning">
              {conversation.member_presence_message}
            </Chip>
          ) : null}
          {conversation.description ? (
            <Typography color="muted" align="center" className="pt-1">
              {conversation.description}
            </Typography>
          ) : null}
        </CanvasPanel>

        <CanvasPanel className="overflow-hidden py-1">
          <ToggleRow
            icon={<BellOff size={20} color={foreground} />}
            label={t("info.mute")}
            value={conversation.is_muted}
            onChange={(v) => toggle({ is_muted: v })}
          />
          <ToggleRow
            icon={<Pin size={20} color={foreground} />}
            label={t("info.pin")}
            value={conversation.is_pinned}
            onChange={(v) => toggle({ is_pinned: v })}
          />
        </CanvasPanel>

        {error && (
          <Typography type="body-sm" className="text-danger px-1">
            {t("chat.actionError")}
          </Typography>
        )}

        {!isDirect && (
          <View className="gap-2">
            <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-1">
              {t("chat.members", { count: members.length })}
            </Typography>
            <CanvasPanel className="py-1">
              {members.length === 0 ? (
                <View className="py-6 items-center">
                  <Spinner />
                </View>
              ) : (
                members.map((m) => {
                  const memberName = m.display_name || m.username || "";
                  const isMe = m.user_id === myId;
                  return (
                    <UserRow
                      key={m.user_id}
                      name={isMe ? `${memberName} (${t("chats.you")})` : memberName}
                      subtitle={m.username ? `@${m.username}` : null}
                      avatarUrl={m.avatar_url}
                      presence={onlineUsers[m.user_id] ?? m.presence}
                      right={
                        m.role !== "member" ? (
                          <Chip size="sm" variant="soft">
                            {t(`roles.${m.role}`, { defaultValue: m.role })}
                          </Chip>
                        ) : undefined
                      }
                    />
                  );
                })
              )}
            </CanvasPanel>
          </View>
        )}

        {!isDirect && (
          <Button variant="danger-soft" onPress={leave} isDisabled={leaving}>
            {leaving ? <Spinner size="sm" color={danger} /> : (
              <View className="flex-row items-center gap-2">
                <LogOut size={18} color={danger} />
                <Typography weight="semibold" className="text-danger">
                  {conversation.type === "channel" ? t("info.leaveChannel") : t("info.leave")}
                </Typography>
              </View>
            )}
          </Button>
        )}
      </ScrollView>
    </CanvasBackground>
  );
}
