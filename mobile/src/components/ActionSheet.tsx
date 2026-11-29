import { BlurView } from "expo-blur";
import { Typography } from "heroui-native";
import { useCallback, useEffect, useState, type JSX, type ReactNode } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUniwind } from "uniwind";
import AnimatedPressable from "@/components/AnimatedPressable";
import { haptics } from "@/lib/haptics";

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
  /** Tarjeta de vista previa flotante arriba de las acciones (ej. resumen de un chat). */
  preview?: ReactNode;
  header?: ReactNode;
  actions: SheetAction[];
  onClose: () => void;
}

const OPEN_SPRING = { damping: 22, stiffness: 270, mass: 0.78 };
const CLOSE_MS = 175;

function SheetRow({
  action,
  last,
  onPress,
}: {
  action: SheetAction;
  last: boolean;
  onPress: () => void;
}): JSX.Element {
  return (
    <AnimatedPressable
      scaleTo={0.98}
      haptic="tap"
      onPress={onPress}
      className={`flex-row items-center gap-3.5 px-4 py-3 active:bg-surface-secondary ${last ? "" : "border-b border-separator"}`}
    >
      <View
        className={`w-9 h-9 rounded-2xl items-center justify-center ${
          action.danger ? "bg-danger-soft" : "bg-surface-secondary"
        }`}
      >
        {action.icon}
      </View>
      <Typography weight="medium" className={`flex-1 ${action.danger ? "text-danger" : "text-foreground"}`}>
        {action.label}
      </Typography>
    </AnimatedPressable>
  );
}

/**
 * Hoja contextual flotante de Lienzo Espacial:
 * - Fondo velado con blur (iOS) / scrim índigo profundo (Android)
 * - Tarjeta de vista previa opcional arriba (ej. tarjeta del chat al mantener presionado)
 * - Acciones con íconos en squircle y acciones destructivas separadas en su propia tarjeta
 * - Arrastre hacia abajo (`Gesture.Pan`) para cerrar
 */
export default function ActionSheet({ visible, title, preview, header, actions, onClose }: Props): JSX.Element {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { theme } = useUniwind();
  const isLight = theme === "light";
  const [sheetHeight, setSheetHeight] = useState(340);
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      dragY.set(0);
      progress.set(reducedMotion ? withTiming(1, { duration: 1 }) : withSpring(1, OPEN_SPRING));
    }
  }, [visible, reducedMotion, progress, dragY]);

  const finishClose = useCallback(
    (after?: () => void) => {
      onClose();
      after?.();
    },
    [onClose],
  );

  const close = useCallback(
    (after?: () => void) => {
      const duration = reducedMotion ? 1 : CLOSE_MS;
      progress.set(withTiming(0, { duration }));
      // La acción elegida no puede viajar en el callback de Reanimated (hilo de UI):
      // se cierra desde JS cuando termina la animación.
      setTimeout(() => finishClose(after), duration);
    },
    [finishClose, progress, reducedMotion],
  );

  const pan = Gesture.Pan()
    .activeOffsetY(8)
    .onUpdate((e) => {
      dragY.set(e.translationY < 0 ? e.translationY * 0.16 : e.translationY);
    })
    .onEnd((e) => {
      if (e.translationY > 80 || e.velocityY > 600) {
        dragY.set(
          withTiming(sheetHeight + 60, { duration: reducedMotion ? 1 : 160 }, (finished) => {
            if (finished) runOnJS(finishClose)();
          }),
        );
        progress.set(withTiming(0, { duration: reducedMotion ? 1 : 160 }));
      } else {
        dragY.set(withSpring(0, OPEN_SPRING));
      }
    });

  const backdrop = useAnimatedStyle(() => {
    const dragFade = interpolate(dragY.get(), [0, Math.max(120, sheetHeight)], [1, 0], "clamp");
    return { opacity: progress.get() * dragFade };
  }, [sheetHeight]);

  const sheetStyle = useAnimatedStyle(
    () => ({
      opacity: interpolate(progress.get(), [0, 0.35], [0, 1], "clamp"),
      transform: [{ translateY: interpolate(progress.get(), [0, 1], [sheetHeight + 48, 0]) + dragY.get() }],
    }),
    [sheetHeight],
  );

  const normalActions = actions.filter((a) => !a.danger);
  const dangerActions = actions.filter((a) => a.danger);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={() => close()} statusBarTranslucent navigationBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, backdrop]}>
          {Platform.OS === "ios" ? (
            <BlurView intensity={32} tint={isLight ? "light" : "dark"} style={StyleSheet.absoluteFill} />
          ) : null}
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: isLight ? "rgba(26, 26, 46, 0.32)" : "rgba(7, 9, 18, 0.68)" },
            ]}
          />
          <Pressable style={StyleSheet.absoluteFill} onPress={() => close()} />
        </Animated.View>

        <GestureDetector gesture={pan}>
          <Animated.View
            onLayout={(e) => setSheetHeight(e.nativeEvent.layout.height)}
            style={[{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 12 }, sheetStyle]}
            className="px-3.5 gap-2.5"
          >
            {/* Tarjeta flotante de vista previa (si la pantalla la provee) */}
            {preview ? (
              <View className="rounded-[26px] shadow-overlay">
                <View className="rounded-[26px] bg-overlay border border-border overflow-hidden">
                  {preview}
                </View>
              </View>
            ) : null}

            {/* Tarjeta principal de acciones */}
            <View className="rounded-[26px] shadow-overlay">
              <View className="rounded-[26px] bg-overlay border border-border overflow-hidden">
                <View className="items-center pt-2.5 pb-1">
                  <View className="w-10 h-1 rounded-full bg-separator" />
                </View>
                {header}
                {title ? (
                  <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-4 pt-2 pb-1.5">
                    {title}
                  </Typography>
                ) : null}
                <View>
                  {normalActions.map((action, idx) => (
                    <SheetRow
                      key={action.key}
                      action={action}
                      last={idx === normalActions.length - 1}
                      onPress={() => {
                        haptics.tap();
                        close(action.onPress);
                      }}
                    />
                  ))}
                </View>
              </View>
            </View>

            {/* Acciones destructivas separadas en su propia cápsula */}
            {dangerActions.length > 0 && (
              <View className="rounded-[24px] shadow-overlay">
                <View className="rounded-[24px] bg-overlay border border-danger/25 overflow-hidden">
                  {dangerActions.map((action, idx) => (
                    <SheetRow
                      key={action.key}
                      action={action}
                      last={idx === dangerActions.length - 1}
                      onPress={() => {
                        haptics.tap();
                        close(action.onPress);
                      }}
                    />
                  ))}
                </View>
              </View>
            )}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}
