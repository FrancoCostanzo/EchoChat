import type { BottomTabBarProps } from "expo-router/tabs";
import { Typography, useThemeColor } from "heroui-native";
import { useEffect, useState, type JSX } from "react";
import { View } from "react-native";
import Animated, {
  ZoomIn,
  ZoomOut,
  interpolate,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AnimatedPressable from "@/components/AnimatedPressable";
import GlassView from "@/components/GlassView";
import { haptics } from "@/lib/haptics";

/** Alto que ocupa la barra; las pantallas de pestañas lo dejan libre abajo. */
export const TAB_BAR_HEIGHT = 64;

export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  return TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 16;
}

interface TabItemProps {
  label: string;
  icon: (color: string) => JSX.Element;
  focused: boolean;
  badge?: number;
  onPress: () => void;
}

function TabItem({ label, icon, focused, badge, onPress }: TabItemProps): JSX.Element {
  const [accent, muted, accentForeground] = useThemeColor(["accent", "muted", "accent-foreground"]);

  return (
    <AnimatedPressable
      scaleTo={0.92}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      className="flex-1 items-center justify-center gap-0.5"
    >
      <View className="items-center justify-center w-14 h-8">
        {icon(focused ? accentForeground : muted)}
        {!!badge && (
          <Animated.View
            entering={ZoomIn.springify().damping(18)}
            exiting={ZoomOut.duration(140)}
            className="absolute -top-1 right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-energy items-center justify-center"
          >
            <Typography type="body-xs" weight="bold" className="text-energy-foreground text-[10px]">
              {badge > 99 ? "99+" : String(badge)}
            </Typography>
          </Animated.View>
        )}
      </View>
      <Typography type="body-xs" weight={focused ? "semibold" : "medium"} style={{ color: focused ? accent : muted }}>
        {label}
      </Typography>
    </AnimatedPressable>
  );
}

const PILL_WIDTH = 56;
const PILL_SPRING = { damping: 20, stiffness: 260, mass: 0.7 };

/**
 * Barra inferior flotante (SPATIAL_CANVAS.md §3, "dock → bottom-bar"): cápsula
 * de vidrio con píldora violeta deslizante compartida y ocultado sincronizado
 * con el teclado nativo.
 */
export default function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps): JSX.Element {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const keyboard = useAnimatedKeyboard();
  const [barWidth, setBarWidth] = useState(0);
  const activeIndex = useSharedValue(state.index);
  const count = Math.max(1, state.routes.length);

  useEffect(() => {
    activeIndex.set(reducedMotion ? withTiming(state.index, { duration: 1 }) : withSpring(state.index, PILL_SPRING));
  }, [state.index, reducedMotion, activeIndex]);

  const tabWidth = barWidth / count;

  const pillStyle = useAnimatedStyle(() => {
    if (tabWidth <= 0) return { opacity: 0 };
    const x = activeIndex.get() * tabWidth + (tabWidth - PILL_WIDTH) / 2;
    return {
      opacity: 1,
      transform: [{ translateX: x }],
    };
  }, [tabWidth]);

  // Se desliza suavemente hacia abajo cuando sube el teclado, sin cortar el montaje.
  const barVisibility = useAnimatedStyle(() => {
    const kh = keyboard.height.get();
    const progress = interpolate(kh, [0, 80], [0, 1], "clamp");
    return {
      opacity: 1 - progress,
      transform: [{ translateY: progress * (TAB_BAR_HEIGHT + 32) }],
    };
  });

  return (
    <Animated.View
      pointerEvents="box-none"
      className="absolute left-4 right-4"
      style={[{ bottom: Math.max(insets.bottom, 12) }, barVisibility]}
    >
      <GlassView shadow="overlay" outerClassName="rounded-full" className="flex-row rounded-full" style={{ height: TAB_BAR_HEIGHT }}>
        <View
          className="flex-1 flex-row relative"
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
        >
          <Animated.View
            pointerEvents="none"
            className="absolute top-[7px] rounded-full bg-accent shadow-surface"
            style={[{ width: PILL_WIDTH, height: 32 }, pillStyle]}
          />
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const focused = state.index === index;
            return (
              <TabItem
                key={route.key}
                label={String(options.title ?? route.name)}
                icon={(color) => options.tabBarIcon?.({ focused, color, size: 22 }) as JSX.Element}
                badge={typeof options.tabBarBadge === "number" ? options.tabBarBadge : undefined}
                focused={focused}
                onPress={() => {
                  const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                  if (!focused && !event.defaultPrevented) {
                    haptics.tap();
                    navigateToTab(route.key);
                  }
                }}
              />
            );
          })}
        </View>
      </GlassView>
    </Animated.View>
  );
}
