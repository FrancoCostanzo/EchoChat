import { BlurView } from "expo-blur";
import type { JSX, ReactNode } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useUniwind } from "uniwind";

/**
 * Superficie "glass" para barras flotantes.
 *
 * Separa el contenedor exterior (que proyecta la sombra coloreada del Lienzo
 * Espacial sin `overflow-hidden`) del interior recortado con blur y brillo
 * especular superior. En Android, donde BlurView es costoso, usa una base más
 * sólida + línea superior especular para que el texto detrás no ensucie la lectura.
 */
interface Props {
  children?: ReactNode;
  className?: string;
  outerClassName?: string;
  shadow?: "none" | "surface" | "overlay";
  style?: StyleProp<ViewStyle>;
}

const ANDROID_GLASS = {
  dark: "rgba(21, 24, 38, 0.92)",
  light: "rgba(255, 255, 255, 0.94)",
};

const TOP_SPECULAR = {
  dark: "rgba(255, 255, 255, 0.09)",
  light: "rgba(255, 255, 255, 0.75)",
};

export default function GlassView({
  children,
  className = "",
  outerClassName = "",
  shadow = "none",
  style,
}: Props): JSX.Element {
  const { theme } = useUniwind();
  const isLight = theme === "light";
  const shadowClass = shadow === "overlay" ? "shadow-overlay" : shadow === "surface" ? "shadow-surface" : "";

  const inner = (
    <View className={`overflow-hidden border border-border ${className}`} style={style}>
      {Platform.OS === "ios" ? (
        <>
          <BlurView intensity={45} tint={isLight ? "light" : "dark"} style={StyleSheet.absoluteFill} />
          <View className="absolute inset-0 bg-glass" />
        </>
      ) : (
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: isLight ? ANDROID_GLASS.light : ANDROID_GLASS.dark },
          ]}
        />
      )}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: StyleSheet.hairlineWidth,
          backgroundColor: isLight ? TOP_SPECULAR.light : TOP_SPECULAR.dark,
        }}
      />
      {children}
    </View>
  );

  if (!shadowClass && !outerClassName) return inner;

  return <View className={`${shadowClass} ${outerClassName}`}>{inner}</View>;
}
