import { Typography } from "heroui-native";
import { useEffect, useState, type JSX } from "react";
import { View } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import AnimatedPressable from "@/components/AnimatedPressable";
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

const PADDING = 4;
const SPRING = { damping: 22, stiffness: 290, mass: 0.7 };

/** Selector de opciones en cápsula (tema, idioma) con píldora violeta deslizante. */
export default function SegmentedControl<T extends string>({ options, value, onChange }: Props<T>): JSX.Element {
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const position = useSharedValue(selectedIndex);

  useEffect(() => {
    position.set(reducedMotion ? withTiming(selectedIndex, { duration: 1 }) : withSpring(selectedIndex, SPRING));
  }, [selectedIndex, reducedMotion, position]);

  const itemWidth = width > 0 ? (width - PADDING * 2) / Math.max(1, options.length) : 0;

  const thumbStyle = useAnimatedStyle(() => {
    if (itemWidth <= 0) return { opacity: 0 };
    return {
      opacity: 1,
      width: itemWidth,
      transform: [{ translateX: position.get() * itemWidth }],
    };
  }, [itemWidth]);

  return (
    <View
      className="flex-row rounded-full bg-surface-secondary p-1 relative"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <Animated.View
        pointerEvents="none"
        className="absolute top-1 bottom-1 left-1 rounded-full bg-accent shadow-surface"
        style={thumbStyle}
      />
      {options.map((option) => {
        const active = option.value === value;
        return (
          <AnimatedPressable
            key={option.value}
            scaleTo={0.96}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (active) return;
              haptics.tap();
              onChange(option.value);
            }}
            className="flex-1 items-center rounded-full py-2"
          >
            <Typography
              type="body-sm"
              weight={active ? "semibold" : "medium"}
              className={active ? "text-accent-foreground" : "text-muted"}
            >
              {option.label}
            </Typography>
          </AnimatedPressable>
        );
      })}
    </View>
  );
}
