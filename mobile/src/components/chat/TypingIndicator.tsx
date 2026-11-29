import { Typography } from "heroui-native";
import { useEffect, type JSX } from "react";
import { View } from "react-native";
import Animated, {
  FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from "react-native-reanimated";

function Dot({ delay }: { delay: number }): JSX.Element {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(delay, withRepeat(withSequence(withTiming(-4, { duration: 260 }), withTiming(0, { duration: 260 })), -1));
  }, [delay, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View className="w-1.5 h-1.5 rounded-full bg-muted" style={style} />;
}

/** Burbuja de "escribiendo…" al pie de la conversación. */
export default function TypingIndicator({ label }: { label: string | null }): JSX.Element {
  return (
    <Animated.View entering={FadeIn} exiting={FadeOut} className="flex-row items-center gap-2 px-3 mb-2">
      <View className="flex-row items-center gap-1 rounded-3xl rounded-bl-md bg-bubble-other border border-border px-3.5 py-3">
        <Dot delay={0} />
        <Dot delay={140} />
        <Dot delay={280} />
      </View>
      {label ? (
        <Typography type="body-xs" color="muted">
          {label}
        </Typography>
      ) : null}
    </Animated.View>
  );
}
