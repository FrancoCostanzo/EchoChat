import type { JSX } from "react";
import { View, type ViewProps } from "react-native";

/**
 * Primitiva de superficie del Lienzo Espacial, equivalente móvil de
 * frontend/src/components/CanvasPanel.tsx: toda la profundidad (radio, borde
 * semitransparente, sombra de color) se decide acá.
 */
interface Props extends ViewProps {
  elevation?: 1 | 2;
  className?: string;
}

export default function CanvasPanel({ elevation = 1, className = "", ...rest }: Props): JSX.Element {
  const depth = elevation === 2 ? "shadow-overlay bg-overlay" : "shadow-surface bg-surface";
  return <View className={`rounded-3xl border border-border ${depth} ${className}`} {...rest} />;
}
