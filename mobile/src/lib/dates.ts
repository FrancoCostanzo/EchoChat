import type { TFunction } from "i18next";

/**
 * Fechas de la app. A diferencia de frontend/src/lib/dates.ts (fijo en
 * español), acá se usa el idioma activo: `toLocale*` con el código de i18n.
 */
function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function yesterday(): Date {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d;
}

export function formatTime(iso: string | null | undefined, lang: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
}

/** Hora si es de hoy, "Ayer", o fecha corta (lista de chats). */
export function formatListTime(iso: string | null | undefined, t: TFunction, lang: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (isSameDay(date, new Date())) return formatTime(iso, lang);
  if (isSameDay(date, yesterday())) return t("dates.yesterday");
  return date.toLocaleDateString(lang, { day: "2-digit", month: "2-digit", year: "2-digit" });
}

/** Separador de día dentro de una conversación. */
export function formatDaySeparator(iso: string | null | undefined, t: TFunction, lang: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (isSameDay(date, new Date())) return t("dates.today");
  if (isSameDay(date, yesterday())) return t("dates.yesterday");
  const label = date.toLocaleDateString(lang, { weekday: "long", day: "numeric", month: "long" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function dayKey(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}
