import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "@/locales/en.json";
import es from "@/locales/es.json";
import pt from "@/locales/pt.json";

export const SUPPORTED_LANGUAGES = ["es", "en", "pt"] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/** Idioma del teléfono si lo soportamos; si no, español (igual que la web). */
function detectLanguage(): AppLanguage {
  const code = getLocales()[0]?.languageCode ?? "es";
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(code) ? (code as AppLanguage) : "es";
}

void i18n.use(initReactI18next).init({
  resources: {
    es: { translation: es },
    en: { translation: en },
    pt: { translation: pt },
  },
  lng: detectLanguage(),
  fallbackLng: "es",
  interpolation: { escapeValue: false },
});

export default i18n;
