import { Typography } from "heroui-native";
import { memo, type JSX } from "react";
import { View } from "react-native";

function DaySeparator({ label }: { label: string }): JSX.Element {
  return (
    <View className="items-center my-3">
      <View className="rounded-full bg-glass border border-border px-3 py-1">
        <Typography type="body-xs" weight="semibold" color="muted">
          {label}
        </Typography>
      </View>
    </View>
  );
}

export default memo(DaySeparator);
