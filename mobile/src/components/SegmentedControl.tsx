import { Typography } from "heroui-native";
import type { JSX } from "react";
import { Pressable, View } from "react-native";
import { haptics } from "@/lib/haptics";

interface Option<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** Selector de opciones en cápsula (tema, idioma). La opción activa va en violeta. */
export default function SegmentedControl<T extends string>({ options, value, onChange }: Props<T>): JSX.Element {
  return (
    <View className="flex-row rounded-full bg-surface-secondary p-1 gap-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (active) return;
              haptics.tap();
              onChange(option.value);
            }}
            className={`flex-1 items-center rounded-full py-2 ${active ? "bg-accent" : ""}`}
          >
            <Typography
              type="body-sm"
              weight={active ? "semibold" : "medium"}
              className={active ? "text-accent-foreground" : "text-muted"}
            >
              {option.label}
            </Typography>
          </Pressable>
        );
      })}
    </View>
  );
}
