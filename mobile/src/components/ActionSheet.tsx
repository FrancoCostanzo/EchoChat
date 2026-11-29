import { Typography } from "heroui-native";
import { useEffect, type JSX, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export interface SheetAction {
  key: string;
  label: string;
  icon: ReactNode;
  danger?: boolean;
  onPress: () => void;
}

interface Props {
  visible: boolean;
  title?: string;
  header?: ReactNode;
  actions: SheetAction[];
  onClose: () => void;
}

const CLOSE_MS = 180;

/**
 * Hoja inferior de acciones (long-press sobre un chat, opciones del detalle).
 * Se arma con Modal + Reanimated porque la BottomSheet de HeroUI Native
 * depende de un módulo nativo que no está en Expo Go.
 */
export default function ActionSheet({ visible, title, header, actions, onClose }: Props): JSX.Element {
  const insets = useSafeAreaInsets();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) progress.set(withSpring(1, { damping: 20, stiffness: 220 }));
  }, [visible, progress]);

  const close = (after?: () => void) => {
    progress.set(withTiming(0, { duration: CLOSE_MS }));
    setTimeout(() => {
      onClose();
      after?.();
    }, CLOSE_MS);
  };

  const backdrop = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const sheet = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(progress.get(), [0, 1], [400, 0]) }],
  }));

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, backdrop]} className="bg-backdrop">
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} />
      </Animated.View>
      <Animated.View style={[{ position: "absolute", left: 0, right: 0, bottom: 0 }, sheet]}>
        <View className="mx-3 rounded-[28px] bg-overlay border border-border shadow-overlay overflow-hidden" style={{ marginBottom: insets.bottom + 12 }}>
          <View className="items-center pt-2.5">
            <View className="w-10 h-1 rounded-full bg-separator" />
          </View>
          {header}
          {title ? (
            <Typography type="body-sm" weight="semibold" color="muted" className="px-5 pt-3 pb-1">
              {title}
            </Typography>
          ) : null}
          <View className="py-1.5">
            {actions.map((action) => (
              <Pressable
                key={action.key}
                onPress={() => close(action.onPress)}
                className="flex-row items-center gap-4 px-5 py-3.5 active:bg-surface-secondary"
              >
                {action.icon}
                <Typography weight="medium" className={action.danger ? "text-danger" : "text-foreground"}>
                  {action.label}
                </Typography>
              </Pressable>
            ))}
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}
