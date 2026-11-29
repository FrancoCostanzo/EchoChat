import { useThemeColor } from "heroui-native";
import { Search, X } from "lucide-react-native";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, TextInput, View } from "react-native";

interface Props {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}

/** Buscador en cápsula usado en chats, contactos y canales. */
export default function SearchField({ value, onChangeText, placeholder, autoFocus }: Props): JSX.Element {
  const { t } = useTranslation();
  const [muted, foreground] = useThemeColor(["muted", "foreground"]);
  return (
    <View className="flex-row items-center gap-2 rounded-2xl bg-surface border border-border px-3 h-11">
      <Search size={18} color={muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={muted}
        className="flex-1 font-normal text-[15px] text-foreground"
        style={{ color: foreground }}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        autoFocus={autoFocus}
      />
      {value ? (
        <Pressable onPress={() => onChangeText("")} hitSlop={8} accessibilityLabel={t("chats.clearSearch")}>
          <X size={18} color={muted} />
        </Pressable>
      ) : null}
    </View>
  );
}
