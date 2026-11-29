import { BlurView } from "expo-blur";
import type { JSX, ReactNode } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useUniwind } from "uniwind";

/**
 * Superficie "glass" para barras flotantes. En iOS es blur real; en Android el
 * blur de expo-blur todavía es experimental y caro, así que se usa el mismo
 * color translúcido (`bg-glass`) sin desenfoque.
 */
interface Props {
  children?: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
}

export default function GlassView({ children, className = "", style }: Props): JSX.Element {
  const { theme } = useUniwind();
  return (
    <View className={`overflow-hidden border border-border ${className}`} style={style}>
      {Platform.OS === "ios" ? (
        <BlurView intensity={40} tint={theme === "light" ? "light" : "dark"} style={StyleSheet.absoluteFill} />
      ) : null}
      <View className="absolute inset-0 bg-glass" />
      {children}
    </View>
  );
}
