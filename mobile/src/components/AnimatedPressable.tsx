import type { JSX, ReactNode } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { haptics } from "@/lib/haptics";

const AnimatedPressableBase = Animated.createAnimatedComponent(Pressable);

interface Props extends Omit<PressableProps, "style" | "children"> {
  children?: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
  /** Escala mínima al mantener presionado (default 0.96). */
  scaleTo?: number;
  haptic?: "tap" | "light" | "press" | "none";
}

const SPRING = { damping: 18, stiffness: 420, mass: 0.6 };

/**
 * Primitiva táctil para botones, filas, chips y tabs: responde al toque con un
 * spring sutil en el hilo de UI y opcionalmente un pulso háptico.
 */
export default function AnimatedPressable({
  children,
  className,
  style,
  scaleTo = 0.96,
  haptic = "none",
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  ...rest
}: Props): JSX.Element {
  const reducedMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <AnimatedPressableBase
      disabled={disabled}
      className={className}
      style={[animatedStyle, style]}
      onPressIn={(e) => {
        if (!reducedMotion && !disabled) scale.set(withSpring(scaleTo, SPRING));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reducedMotion) scale.set(withSpring(1, SPRING));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (!disabled && haptic !== "none") haptics[haptic]();
        onPress?.(e);
      }}
      {...rest}
    >
      {children}
    </AnimatedPressableBase>
  );
}
