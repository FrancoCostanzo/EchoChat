import { LinearGradient } from "expo-linear-gradient";
import { useEffect, type JSX, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useUniwind } from "uniwind";

/**
 * "El fondo es un escenario, no un color" (docs/SPATIAL_CANVAS.md §1): base
 * índigo-negro (o papel cálido en claro) con glows ambientales violeta y menta
 * que respiran suavemente (respetando reduce-motion).
 */
const PALETTES = {
  dark: {
    base: ["#0B0D14", "#10112A", "#0B0D14"] as const,
    glowTop: ["rgba(90,100,234,0.22)", "rgba(90,100,234,0.06)", "rgba(90,100,234,0)"] as const,
    glowBottom: ["rgba(61,220,151,0)", "rgba(61,220,151,0.04)", "rgba(61,220,151,0.08)"] as const,
  },
  light: {
    base: ["#F6F5F1", "#F1EEF9", "#F6F5F1"] as const,
    glowTop: ["rgba(90,100,234,0.12)", "rgba(90,100,234,0.03)", "rgba(90,100,234,0)"] as const,
    glowBottom: ["rgba(15,169,104,0)", "rgba(15,169,104,0.03)", "rgba(15,169,104,0.06)"] as const,
  },
};

/**
 * Fondo del área de chat, igual que `.echo-chat-bg` de la web: base ink-700
 * (o blanco en claro) con glows del acento arriba y abajo a la derecha.
 */
const CHAT_PALETTES = {
  dark: {
    base: ["#282A36", "#282A36"] as const,
    glowTop: ["rgba(90,100,234,0.16)", "rgba(90,100,234,0.04)", "rgba(90,100,234,0)"] as const,
    glowBottom: ["rgba(90,100,234,0)", "rgba(90,100,234,0.04)", "rgba(90,100,234,0.10)"] as const,
  },
  light: {
    base: ["#FFFFFF", "#FFFFFF"] as const,
    glowTop: ["rgba(90,100,234,0.10)", "rgba(90,100,234,0.03)", "rgba(90,100,234,0)"] as const,
    glowBottom: ["rgba(90,100,234,0)", "rgba(90,100,234,0.03)", "rgba(90,100,234,0.07)"] as const,
  },
};

interface Props {
  children?: ReactNode;
  className?: string;
  /** `chat`: el fondo del área de conversación de la web (ink-700). */
  variant?: "canvas" | "chat";
}

export default function CanvasBackground({ children, className = "", variant = "canvas" }: Props): JSX.Element {
  const { theme } = useUniwind();
  const reducedMotion = useReducedMotion();
  const palettes = variant === "chat" ? CHAT_PALETTES : PALETTES;
  const palette = theme === "light" ? palettes.light : palettes.dark;
  const breath = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      breath.set(0);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    breath.set(
      withRepeat(
        withSequence(withTiming(1, { duration: 6000, easing: ease }), withTiming(0, { duration: 6000, easing: ease })),
        -1,
      ),
    );
    return () => cancelAnimation(breath);
  }, [reducedMotion, breath]);

  const topGlowStyle = useAnimatedStyle(() => ({
    opacity: 0.82 + breath.get() * 0.18,
    transform: [{ translateY: breath.get() * 10 }],
  }));

  const bottomGlowStyle = useAnimatedStyle(() => ({
    opacity: 1 - breath.get() * 0.22,
    transform: [{ translateY: -breath.get() * 8 }],
  }));

  return (
    <View className={`flex-1 ${className}`}>
      <LinearGradient colors={palette.base} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { bottom: "45%" }, topGlowStyle]}>
        <LinearGradient colors={palette.glowTop} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: "52%" }, bottomGlowStyle]}>
        <LinearGradient colors={palette.glowBottom} start={{ x: 0.2, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      {children}
    </View>
  );
}
