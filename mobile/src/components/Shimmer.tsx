import { useEffect, type JSX } from "react";
import type { StyleProp, ViewStyle } from "react-native";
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

interface Props {
  className?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Bloque skeleton con pulso suave en el hilo de UI (reemplaza los <Spinner />
 * pelados mientras cargan listas y conversaciones).
 */
export default function Shimmer({ className = "", style }: Props): JSX.Element {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(0.55);

  useEffect(() => {
    if (reducedMotion) {
      opacity.set(0.6);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    opacity.set(
      withRepeat(
        withSequence(withTiming(1, { duration: 700, easing: ease }), withTiming(0.42, { duration: 700, easing: ease })),
        -1,
      ),
    );
    return () => cancelAnimation(opacity);
  }, [reducedMotion, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  return <Animated.View className={`bg-surface-secondary ${className}`} style={[animatedStyle, style]} />;
}
