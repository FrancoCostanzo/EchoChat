import { Typography, useThemeColor } from "heroui-native";
import { Check } from "lucide-react-native";
import { memo, type JSX, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import ConversationAvatar from "@/components/ConversationAvatar";

interface Props {
  name: string;
  subtitle?: string | null;
  avatarUrl?: string | null;
  presence?: string | null;
  /** Tipo de conversación, cuando la fila es un chat (ver ConversationAvatar). */
  kind?: string | null;
  /** Modo selección (crear grupo): muestra el check a la derecha. */
  selected?: boolean;
  right?: ReactNode;
  onPress?: () => void;
}

function UserRow({ name, subtitle, avatarUrl, presence, selected, right, onPress, kind }: Props): JSX.Element {
  const accentForeground = useThemeColor("accent-foreground");
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      className="mx-3 flex-row items-center gap-3 rounded-2xl px-3 py-2.5 active:bg-surface-secondary"
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityState={selected !== undefined ? { selected } : undefined}
    >
      <ConversationAvatar name={name} url={avatarUrl ?? null} presence={presence} kind={kind} />
      <View className="flex-1">
        <Typography weight="semibold" className="text-foreground" truncate>
          {name}
        </Typography>
        {subtitle ? (
          <Typography type="body-sm" color="muted" truncate>
            {subtitle}
          </Typography>
        ) : null}
      </View>
      {right}
      {selected !== undefined && (
        <View
          className={`w-6 h-6 rounded-full items-center justify-center border-2 ${
            selected ? "bg-accent border-accent" : "border-border"
          }`}
        >
          {selected ? <Check size={14} color={accentForeground} strokeWidth={3} /> : null}
        </View>
      )}
    </Pressable>
  );
}

export default memo(UserRow);
