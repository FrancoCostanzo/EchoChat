import type { BottomTabBarProps } from "expo-router/tabs";
import { Typography, useThemeColor } from "heroui-native";
import { useEffect, useState, type JSX } from "react";
import { Keyboard, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
  const pill = useAnimatedStyle(() => ({
    opacity: withSpring(focused ? 1 : 0, { damping: 18 }),
    transform: [{ scale: withSpring(focused ? 1 : 0.7, { damping: 14 }) }],
  }));

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      className="flex-1 items-center justify-center gap-0.5"
    >
      <View className="items-center justify-center w-14 h-8">
        <Animated.View className="absolute inset-0 rounded-full bg-accent shadow-overlay" style={pill} />
        {icon(focused ? accentForeground : muted)}
        {!!badge && (
          <View className="absolute -top-1 right-1 min-w-4.5 h-4.5 px-1 rounded-full bg-energy items-center justify-center">
            <Typography type="body-xs" weight="bold" className="text-energy-foreground text-[10px]">
              {badge > 99 ? "99+" : String(badge)}
            </Typography>
          </View>
        )}
      </View>
      <Typography type="body-xs" weight={focused ? "semibold" : "medium"} style={{ color: focused ? accent : muted }}>
        {label}
      </Typography>
    </Pressable>
  );
}

/**
 * Barra inferior flotante (SPATIAL_CANVAS.md §3, "dock → bottom-bar" en
 * pantallas chicas): una cápsula de vidrio separada de los bordes, con la
 * pestaña activa marcada por una píldora violeta.
 */
export default function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps): JSX.Element | null {
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  // En Android la barra quedaba flotando arriba del teclado: se oculta mientras está abierto.
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardOpen(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardOpen) return null;

  return (
    <View pointerEvents="box-none" className="absolute left-4 right-4" style={{ bottom: Math.max(insets.bottom, 12) }}>
      <GlassView className="flex-row rounded-full shadow-overlay" style={{ height: TAB_BAR_HEIGHT }}>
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
      </GlassView>
    </View>
  );
}
