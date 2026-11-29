import AsyncStorage from "@react-native-async-storage/async-storage";
import { Uniwind } from "uniwind";
import { create } from "zustand";
import i18n, { SUPPORTED_LANGUAGES, type AppLanguage } from "@/lib/i18n";

/**
 * Preferencias locales del dispositivo: tema e idioma. Igual que en la web, el
 * tema por defecto sigue al sistema y el idioma al del teléfono.
 */
export type ThemePref = "system" | "light" | "dark";

const THEME_KEY = "echochat_theme";
const LANG_KEY = "echochat_lang";

interface PrefsState {
  theme: ThemePref;
  language: AppLanguage;
  load: () => Promise<void>;
  setTheme: (theme: ThemePref) => void;
  setLanguage: (language: AppLanguage) => void;
}

export const usePrefsStore = create<PrefsState>()((set) => ({
  theme: "system",
  language: i18n.language as AppLanguage,

  load: async () => {
    const [theme, language] = await Promise.all([AsyncStorage.getItem(THEME_KEY), AsyncStorage.getItem(LANG_KEY)]);
    if (theme === "light" || theme === "dark") {
      Uniwind.setTheme(theme);
      set({ theme });
    }
    if (language && (SUPPORTED_LANGUAGES as readonly string[]).includes(language)) {
      void i18n.changeLanguage(language);
      set({ language: language as AppLanguage });
    }
  },

  setTheme: (theme) => {
    Uniwind.setTheme(theme);
    set({ theme });
    void AsyncStorage.setItem(THEME_KEY, theme);
  },

  setLanguage: (language) => {
    void i18n.changeLanguage(language);
    set({ language });
    void AsyncStorage.setItem(LANG_KEY, language);
  },
}));
