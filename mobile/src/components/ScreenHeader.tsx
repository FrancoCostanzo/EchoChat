import { Typography } from "heroui-native";
import type { JSX, ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface Props {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}

/** Encabezado de pestaña: título grande en Clash Display (sólo jerarquía, nunca cuerpo). */
export default function ScreenHeader({ title, subtitle, right }: Props): JSX.Element {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-row items-end justify-between px-5 pb-3" style={{ paddingTop: insets.top + 12 }}>
      <View className="flex-1">
        <Typography className="font-display-semibold text-[32px] leading-[38px] tracking-tight text-foreground">
          {title}
        </Typography>
        {subtitle ? (
          <Typography type="body-sm" color="muted">
            {subtitle}
          </Typography>
        ) : null}
      </View>
      {right ? <View className="flex-row items-center gap-1 pb-1">{right}</View> : null}
    </View>
  );
}
