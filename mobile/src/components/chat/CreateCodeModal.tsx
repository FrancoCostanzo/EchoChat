import { Button, Typography, useThemeColor } from "heroui-native";
import { Code2, X } from "lucide-react-native";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import GlassView from "@/components/GlassView";
import { CODE_LANGUAGES } from "@/lib/codeLanguages";
import { haptics } from "@/lib/haptics";

interface Props {
  visible: boolean;
  onClose: () => void;
  onSubmit: (code: string, language: string) => Promise<void>;
}

export default function CreateCodeModal({ visible, onClose, onSubmit }: Props): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [foreground, accent] = useThemeColor(["foreground", "accent"]);

  const [language, setLanguage] = useState("javascript");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      setCode("");
      setLanguage("javascript");
      setBusy(false);
      setError(null);
    }
  }

  const canSubmit = code.trim().length > 0 && !busy;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit(code, language);
      haptics.success();
      onClose();
    } catch {
      haptics.error();
      setError(t("chat.actionError"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <CanvasBackground>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          className="flex-1"
        >
          <GlassView className="border-x-0 border-t-0" style={{ paddingTop: insets.top }}>
            <View className="flex-row items-center justify-between px-3 py-2.5">
              <View className="flex-row items-center gap-2">
                <Code2 size={19} color={accent} />
                <Typography className="font-display text-[19px] text-foreground">
                  {t("code.createTitle")}
                </Typography>
              </View>
              <AnimatedPressable
                scaleTo={0.9}
                haptic="tap"
                onPress={onClose}
                hitSlop={8}
                className="w-9 h-9 rounded-full items-center justify-center active:bg-surface-secondary"
                accessibilityLabel={t("common.close")}
              >
                <X size={20} color={foreground} />
              </AnimatedPressable>
            </View>
          </GlassView>

          <View className="flex-1 p-4 gap-3">
            {error && (
              <View className="rounded-xl bg-danger-soft px-3.5 py-2.5">
                <Typography type="body-sm" className="text-danger">{error}</Typography>
              </View>
            )}

            <View className="gap-1.5">
              <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-1">
                {t("code.languageLabel")}
              </Typography>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
              >
                {CODE_LANGUAGES.map((lang) => {
                  const selected = lang.id === language;
                  return (
                    <AnimatedPressable
                      key={lang.id}
                      scaleTo={0.95}
                      haptic="tap"
                      onPress={() => setLanguage(lang.id)}
                      className={`rounded-full px-3 py-1.5 border ${
                        selected ? "bg-accent border-accent" : "bg-surface border-border"
                      }`}
                    >
                      <Typography
                        type="body-xs"
                        weight="semibold"
                        className={selected ? "text-white" : "text-foreground"}
                      >
                        {t(`code.lang.${lang.id}`, { defaultValue: lang.label })}
                      </Typography>
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>
            </View>

            <View className="flex-1 rounded-2xl overflow-hidden border border-white/10" style={{ backgroundColor: "#0E1020" }}>
              <TextInput
                value={code}
                onChangeText={setCode}
                placeholder={t("code.placeholder")}
                placeholderTextColor="rgba(255,255,255,0.4)"
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                maxLength={20000}
                autoFocus
                className="flex-1 font-mono text-[13px] leading-[20px] text-white/95 p-3.5"
                style={{ textAlignVertical: "top" }}
              />
            </View>
          </View>

          <View
            className="px-4 pt-2 border-t border-separator bg-background"
            style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
          >
            <Button size="lg" isDisabled={!canSubmit} onPress={() => void handleSubmit()}>
              {busy ? t("common.sending") : t("code.sendSubmit")}
            </Button>
          </View>
        </KeyboardAvoidingView>
      </CanvasBackground>
    </Modal>
  );
}
