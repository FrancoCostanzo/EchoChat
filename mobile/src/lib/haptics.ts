import * as Haptics from "expo-haptics";

/** Vibraciones cortas de la app. Ninguna debe romper si el equipo no tiene motor. */
export const haptics = {
  tap: () => void Haptics.selectionAsync().catch(() => {}),
  press: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}),
  success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
};
