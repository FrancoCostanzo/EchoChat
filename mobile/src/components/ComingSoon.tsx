import { Typography } from "heroui-native";
import type { JSX, ReactNode } from "react";
import { View } from "react-native";
import CanvasPanel from "@/components/CanvasPanel";

interface Props {
  icon: ReactNode;
  title: string;
  description: string;
}

/** Estado vacío para secciones que llegan en fases siguientes del plan móvil. */
export default function ComingSoon({ icon, title, description }: Props): JSX.Element {
  return (
    <View className="flex-1 justify-center px-6">
      <CanvasPanel className="items-center gap-3 px-6 py-10">
        <View className="w-16 h-16 rounded-2xl bg-accent-soft items-center justify-center">{icon}</View>
        <Typography className="font-display text-xl text-foreground" align="center">
          {title}
        </Typography>
        <Typography color="muted" align="center">
          {description}
        </Typography>
      </CanvasPanel>
    </View>
  );
}
