import type { JSX } from "react";
import { View, type ViewProps } from "react-native";

/**
 * Primitiva de superficie del Lienzo Espacial, equivalente móvil de
 * frontend/src/components/CanvasPanel.tsx: toda la profundidad (radio, borde
 * semitransparente, sombra de color) se decide acá.
 *
 * `clip` separa la vista de sombra (exterior) del recorte `overflow-hidden`
 * (interior) para no cortar las sombras coloreadas en iOS/Android.
 */
interface Props extends ViewProps {
  elevation?: 1 | 2 | 3;
  clip?: boolean;
  className?: string;
}

export default function CanvasPanel({
  elevation = 1,
  clip = false,
  className = "",
  children,
  style,
  ...rest
}: Props): JSX.Element {
  const shadow = elevation === 1 ? "shadow-surface" : "shadow-overlay";
  const surface = elevation === 1 ? "bg-surface" : "bg-overlay";
  const border = elevation === 3 ? "border-accent/25" : "border-border";

  if (clip) {
    return (
      <View className={`rounded-3xl ${shadow}`} style={style} {...rest}>
        <View className={`overflow-hidden rounded-3xl border ${border} ${surface} ${className}`}>
          {children}
        </View>
      </View>
    );
  }

  return (
    <View className={`rounded-3xl border ${border} ${shadow} ${surface} ${className}`} style={style} {...rest}>
      {children}
    </View>
  );
}
