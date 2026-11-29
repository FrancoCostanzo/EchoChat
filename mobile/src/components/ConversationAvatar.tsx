import { Avatar } from "heroui-native";
import type { JSX } from "react";
import { View } from "react-native";
import { initials } from "@/lib/conversationDisplay";

interface Props {
  name: string;
  url: string | null;
  size?: "sm" | "md" | "lg";
  /** Presencia del otro usuario (sólo directos). `online` pinta el punto menta. */
  presence?: string | null;
}

const DOT_SIZE = { sm: "w-2.5 h-2.5", md: "w-3 h-3", lg: "w-3.5 h-3.5" };

export default function ConversationAvatar({ name, url, size = "md", presence }: Props): JSX.Element {
  const dot =
    presence === "online" ? "bg-energy" : presence === "away" ? "bg-warning" : presence === "busy" || presence === "dnd" ? "bg-danger" : null;
  return (
    <View>
      <Avatar size={size} alt={name} color="accent" variant="soft">
        {url ? <Avatar.Image source={{ uri: url }} /> : null}
        <Avatar.Fallback>{initials(name)}</Avatar.Fallback>
      </Avatar>
      {dot && (
        <View className={`absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-background ${DOT_SIZE[size]} ${dot}`} />
      )}
    </View>
  );
}
