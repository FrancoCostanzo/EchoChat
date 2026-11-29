import { router } from "expo-router";
import { Typography, useThemeColor } from "heroui-native";
import { ChevronLeft } from "lucide-react-native";
import type { JSX, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AnimatedPressable from "@/components/AnimatedPressable";

interface Props {
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
}

/** Encabezado de pantallas apiladas (nuevo grupo, canales, detalle): volver + título. */
export default function StackHeader({ title, subtitle, right }: Props): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const foreground = useThemeColor("foreground");
  return (
    <View className="flex-row items-center gap-1 px-2 pb-2" style={{ paddingTop: insets.top + 8 }}>
      <AnimatedPressable
        scaleTo={0.9}
        haptic="tap"
        onPress={() => router.back()}
        hitSlop={8}
        className="w-10 h-10 items-center justify-center rounded-full active:bg-surface-secondary"
        accessibilityLabel={t("chat.back")}
      >
        <ChevronLeft size={26} color={foreground} />
      </AnimatedPressable>
      <View className="flex-1">
        <Typography className="font-display tracking-tight text-[20px] text-foreground" truncate>
          {title}
        </Typography>
        {subtitle ? (
          <Typography type="body-xs" color="muted" truncate>
            {subtitle}
          </Typography>
        ) : null}
      </View>
      {right}
    </View>
  );
}
