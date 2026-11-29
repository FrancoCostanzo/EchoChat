import { Typography } from "heroui-native";
import { useEffect, type JSX } from "react";
import { View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

function Dot({ delay, reducedMotion }: { delay: number; reducedMotion: boolean }): JSX.Element {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      progress.set(0);
      return;
    }
    const ease = Easing.inOut(Easing.sin);
    progress.set(
      withDelay(
        delay,
        withRepeat(
          withSequence(withTiming(1, { duration: 300, easing: ease }), withTiming(0, { duration: 300, easing: ease })),
          -1,
        ),
      ),
    );
    return () => cancelAnimation(progress);
  }, [delay, reducedMotion, progress]);

  const style = useAnimatedStyle(() => ({
    opacity: 0.4 + progress.get() * 0.6,
    transform: [{ translateY: -progress.get() * 4 }, { scale: 0.9 + progress.get() * 0.2 }],
  }));

  return <Animated.View className="w-1.5 h-1.5 rounded-full bg-muted" style={style} />;
}

/** Burbuja de "escribiendo…" al pie de la conversación. */
export default function TypingIndicator({ label }: { label: string | null }): JSX.Element {
  const reducedMotion = useReducedMotion();
  return (
    <Animated.View
      entering={reducedMotion ? undefined : FadeIn.duration(160)}
      exiting={reducedMotion ? undefined : FadeOut.duration(120)}
      className="flex-row items-center gap-2 px-3 mb-2"
    >
      <View className="flex-row items-center gap-1.5 rounded-3xl rounded-bl-md bg-bubble-other border border-border px-3.5 py-3">
        <Dot delay={0} reducedMotion={reducedMotion} />
        <Dot delay={140} reducedMotion={reducedMotion} />
        <Dot delay={280} reducedMotion={reducedMotion} />
      </View>
      {label ? (
        <Typography type="body-xs" color="muted">
          {label}
        </Typography>
      ) : null}
    </Animated.View>
  );
}
