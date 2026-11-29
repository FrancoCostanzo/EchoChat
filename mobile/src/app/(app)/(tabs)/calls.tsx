import { useThemeColor } from "heroui-native";
import { Phone } from "lucide-react-native";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import ComingSoon from "@/components/ComingSoon";
import { useTabBarSpace } from "@/components/FloatingTabBar";
import ScreenHeader from "@/components/ScreenHeader";

export default function CallsScreen(): JSX.Element {
  const { t } = useTranslation();
  const accent = useThemeColor("accent");
  const tabSpace = useTabBarSpace();
  return (
    <View className="flex-1">
      <ScreenHeader title={t("tabs.calls")} />
      <View className="flex-1" style={{ paddingBottom: tabSpace }}>
        <ComingSoon icon={<Phone color={accent} size={28} />} title={t("calls.soonTitle")} description={t("calls.soonDescription")} />
      </View>
    </View>
  );
}
