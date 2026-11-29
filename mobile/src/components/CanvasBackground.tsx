import { LinearGradient } from "expo-linear-gradient";
import type { JSX, ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useUniwind } from "uniwind";

/**
 * "El fondo es un escenario, no un color" (docs/SPATIAL_CANVAS.md §1): base
 * índigo-negro (o papel cálido en claro) con un glow violeta arriba y uno menta
 * abajo, muy tenues, para que las tarjetas tengan algo sobre qué flotar.
 */
const PALETTES = {
  dark: {
    base: ["#0B0D14", "#10112A", "#0B0D14"] as const,
    glowTop: ["rgba(124,92,255,0.22)", "rgba(124,92,255,0)"] as const,
    glowBottom: ["rgba(61,220,151,0)", "rgba(61,220,151,0.07)"] as const,
  },
  light: {
    base: ["#F6F5F1", "#F1EEF9", "#F6F5F1"] as const,
    glowTop: ["rgba(102,68,232,0.12)", "rgba(102,68,232,0)"] as const,
    glowBottom: ["rgba(15,169,104,0)", "rgba(15,169,104,0.05)"] as const,
  },
};

interface Props {
  children?: ReactNode;
  className?: string;
}

export default function CanvasBackground({ children, className = "" }: Props): JSX.Element {
  const { theme } = useUniwind();
  const palette = theme === "light" ? PALETTES.light : PALETTES.dark;

  return (
    <View className={`flex-1 ${className}`}>
      <LinearGradient colors={palette.base} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={palette.glowTop} style={[StyleSheet.absoluteFill, { bottom: "55%" }]} />
      <LinearGradient colors={palette.glowBottom} style={[StyleSheet.absoluteFill, { top: "60%" }]} />
      {children}
    </View>
  );
}
