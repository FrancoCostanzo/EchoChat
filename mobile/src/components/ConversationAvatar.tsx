import { Avatar, Typography, useThemeColor } from "heroui-native";
import { Hash, Users } from "lucide-react-native";
import type { JSX } from "react";
import { View } from "react-native";
import { initials } from "@/lib/conversationDisplay";

interface Props {
  name: string;
  url: string | null;
  size?: "sm" | "md" | "lg";
  /** Presencia del otro usuario (sólo directos). `online` pinta el punto menta. */
  presence?: string | null;
  /** Tipo de conversación: grupos y canales sin foto muestran un ícono en vez de iniciales. */
  kind?: string | null;
}

const DOT_SIZE = { sm: "w-2.5 h-2.5", md: "w-3 h-3", lg: "w-3.5 h-3.5" };
// Mismos tamaños que el Avatar de HeroUI Native (sm 40, md 48, lg 64 px).
const BOX_SIZE = { sm: "w-10 h-10", md: "w-12 h-12", lg: "w-16 h-16" };
const ICON_SIZE = { sm: 17, md: 20, lg: 26 };
const INITIALS_SIZE = { sm: "text-[11px]", md: "text-sm", lg: "text-lg" };

export default function ConversationAvatar({ name, url, size = "md", presence, kind }: Props): JSX.Element {
  const muted = useThemeColor("muted");
  const dot =
    presence === "online" ? "bg-energy" : presence === "away" ? "bg-warning" : presence === "busy" || presence === "dnd" ? "bg-danger" : null;

  // Grupo o canal sin foto: ícono de personas o "#" sobre un círculo gris, como la
  // lista y el encabezado de la web (ChatLayout.tsx / ConversationPage.tsx).
  if (!url && (kind === "group" || kind === "channel")) {
    const Icon = kind === "group" ? Users : Hash;
    return (
      <View className={`${BOX_SIZE[size]} rounded-full bg-surface-tertiary items-center justify-center`}>
        <Icon size={ICON_SIZE[size]} strokeWidth={2.5} color={muted} />
      </View>
    );
  }

  return (
    <View>
      {url ? (
        // Con foto no se usa Avatar.Fallback: HeroUI lo desmonta al cargar la imagen y
        // en ese desmontaje parcial Reanimated tira "Failed to find shadow node".
        // Las iniciales quedan debajo: si la foto carga la tapa, si falla se ven.
        <Avatar key="image" size={size} alt={name} color="accent" variant="soft">
          <View className="absolute inset-0 items-center justify-center">
            <Typography weight="semibold" className={`text-accent ${INITIALS_SIZE[size]}`}>
              {initials(name)}
            </Typography>
          </View>
          <Avatar.Image source={{ uri: url }} />
        </Avatar>
      ) : (
        // `key` distinta: pasar de un modo al otro desmonta el avatar entero, que no falla.
        <Avatar key="fallback" size={size} alt={name} color="accent" variant="soft">
          <Avatar.Fallback>{initials(name)}</Avatar.Fallback>
        </Avatar>
      )}
      {dot && (
        <View className={`absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-background ${DOT_SIZE[size]} ${dot}`} />
      )}
    </View>
  );
}
