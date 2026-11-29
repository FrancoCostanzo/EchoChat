import { Typography, useThemeColor } from "heroui-native";
import { BellOff, Pin } from "lucide-react-native";
import { memo, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { ConversationResponse } from "@shared/types/conversation";
import AnimatedPressable from "@/components/AnimatedPressable";
import ConversationAvatar from "@/components/ConversationAvatar";
import { conversationAvatarUrl, conversationName, messageSummary } from "@/lib/conversationDisplay";
import { formatListTime } from "@/lib/dates";
import { haptics } from "@/lib/haptics";

interface Props {
  conversation: ConversationResponse;
  typingNames: string[];
  draft?: string;
  onPress: (id: string) => void;
  onLongPress: (conversation: ConversationResponse) => void;
}

function ConversationRow({ conversation: c, typingNames, draft, onPress, onLongPress }: Props): JSX.Element {
  const { t, i18n } = useTranslation();
  const muted = useThemeColor("muted");
  const name = conversationName(c, t);
  const unread = c.unread_count > 0;

  let preview: JSX.Element;
  if (typingNames.length) {
    preview = (
      <Typography type="body-sm" weight="medium" className="text-accent flex-1" truncate>
        {c.type === "direct" ? t("chat.typing") : t("chat.typingNamed", { name: typingNames[0] })}
      </Typography>
    );
  } else if (draft) {
    preview = (
      <Typography type="body-sm" color="muted" className="flex-1" truncate>
        <Typography type="body-sm" weight="semibold" className="text-danger">{t("chats.draft")} </Typography>
        {draft}
      </Typography>
    );
  } else {
    preview = (
      <Typography
        type="body-sm"
        weight={unread ? "medium" : "normal"}
        className={`flex-1 ${unread ? "text-foreground" : "text-muted"}`}
        truncate
      >
        {messageSummary(c.last_message_type, c.last_message_body, t)}
      </Typography>
    );
  }

  return (
    <AnimatedPressable
      scaleTo={0.985}
      onPress={() => onPress(c.id)}
      onLongPress={() => {
        haptics.press();
        onLongPress(c);
      }}
      delayLongPress={280}
      className="mx-3 flex-row items-center gap-3 rounded-2xl px-3 py-2.5 active:bg-surface-secondary"
      accessibilityRole="button"
      accessibilityLabel={name}
    >
      <ConversationAvatar name={name} url={conversationAvatarUrl(c)} kind={c.type} presence={c.type === "direct" ? c.member_presence : null} />
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5">
          <Typography weight={unread ? "bold" : "semibold"} className="flex-1 text-foreground" truncate>
            {name}
          </Typography>
          <Typography className="text-[11px] text-muted">
            {formatListTime(c.last_message_at, t, i18n.language)}
          </Typography>
        </View>
        <View className="flex-row items-center gap-1.5">
          {preview}
          {c.is_muted && <BellOff size={14} color={muted} />}
          {c.is_pinned && <Pin size={14} color={muted} />}
          {unread && (
            // Rojo como en la web (bg-echo-dnd); gris si el chat está silenciado.
            <View className={`min-w-5 h-5 px-1.5 rounded-full items-center justify-center ${c.is_muted ? "bg-default" : "bg-unread"}`}>
              <Typography className={`text-[11px] font-bold ${c.is_muted ? "text-muted" : "text-white"}`}>
                {c.unread_count > 99 ? "99+" : String(c.unread_count)}
              </Typography>
            </View>
          )}
        </View>
      </View>
    </AnimatedPressable>
  );
}

export default memo(ConversationRow);
