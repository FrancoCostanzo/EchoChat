import { Button, Switch, Typography, useThemeColor } from "heroui-native";
import { BarChart3, Plus, Trash2, X } from "lucide-react-native";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { CreatePollRequest } from "@shared/types/poll";
import AnimatedPressable from "@/components/AnimatedPressable";
import CanvasBackground from "@/components/CanvasBackground";
import GlassView from "@/components/GlassView";
import { haptics } from "@/lib/haptics";

interface Props {
  visible: boolean;
  conversationId: string;
  onClose: () => void;
  onSubmit: (data: CreatePollRequest) => Promise<void>;
}

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 10;

export default function CreatePollModal({ visible, conversationId, onClose, onSubmit }: Props): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [foreground, muted, accent, danger] = useThemeColor(["foreground", "muted", "accent", "danger"]);

  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [isMultiple, setIsMultiple] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [prevVisible, setPrevVisible] = useState(visible);
  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      setQuestion("");
      setOptions(["", ""]);
      setIsMultiple(false);
      setIsAnonymous(false);
      setBusy(false);
      setError(null);
    }
  }

  const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
  const canSubmit = question.trim().length > 0 && cleanOptions.length >= MIN_OPTIONS && !busy;

  const updateOption = (index: number, value: string) => {
    setOptions((prev) => prev.map((item, i) => (i === index ? value : item)));
  };

  const addOption = () => {
    if (options.length >= MAX_OPTIONS) return;
    haptics.tap();
    setOptions((prev) => [...prev, ""]);
  };

  const removeOption = (index: number) => {
    if (options.length <= MIN_OPTIONS) return;
    haptics.tap();
    setOptions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        conversation_id: conversationId,
        question: question.trim(),
        options: cleanOptions,
        is_multiple: isMultiple,
        is_anonymous: isAnonymous,
      });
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
                <BarChart3 size={19} color={accent} />
                <Typography className="font-display text-[19px] text-foreground">
                  {t("poll.createTitle")}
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

          <ScrollView
            className="flex-1"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 16 }}
          >
            {error && (
              <View className="rounded-xl bg-danger-soft px-3.5 py-2.5">
                <Typography type="body-sm" className="text-danger">{error}</Typography>
              </View>
            )}

            <View className="gap-1.5">
              <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-1">
                {t("poll.questionLabel")}
              </Typography>
              <TextInput
                value={question}
                onChangeText={setQuestion}
                placeholder={t("poll.questionPlaceholder")}
                placeholderTextColor={muted}
                maxLength={500}
                multiline
                autoFocus
                className="rounded-2xl bg-surface border border-border px-3.5 py-3 text-[15px] text-foreground min-h-[72px]"
                style={{ textAlignVertical: "top" }}
              />
            </View>

            <View className="gap-2">
              <Typography type="body-xs" weight="semibold" color="muted" className="uppercase tracking-wider px-1">
                {t("poll.optionsLabel")}
              </Typography>
              {options.map((opt, idx) => (
                <View key={idx} className="flex-row items-center gap-2">
                  <TextInput
                    value={opt}
                    onChangeText={(v) => updateOption(idx, v)}
                    placeholder={t("poll.optionPlaceholder", { index: idx + 1 })}
                    placeholderTextColor={muted}
                    maxLength={300}
                    className="flex-1 rounded-2xl bg-surface border border-border px-3.5 py-2.5 text-[15px] text-foreground"
                  />
                  {options.length > MIN_OPTIONS && (
                    <AnimatedPressable
                      scaleTo={0.9}
                      haptic="tap"
                      onPress={() => removeOption(idx)}
                      hitSlop={8}
                      className="w-9 h-9 rounded-full items-center justify-center bg-surface border border-border"
                      accessibilityLabel={t("poll.removeOption")}
                    >
                      <Trash2 size={16} color={danger} />
                    </AnimatedPressable>
                  )}
                </View>
              ))}

              {options.length < MAX_OPTIONS && (
                <AnimatedPressable
                  scaleTo={0.98}
                  haptic="tap"
                  onPress={addOption}
                  className="flex-row items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border py-2.5 mt-1 active:bg-surface-secondary"
                >
                  <Plus size={16} color={accent} />
                  <Typography type="body-sm" weight="semibold" className="text-accent">
                    {t("poll.addOption")}
                  </Typography>
                </AnimatedPressable>
              )}
            </View>

            <View className="rounded-2xl bg-surface border border-border overflow-hidden">
              <View className="flex-row items-center justify-between px-4 py-3 border-b border-separator">
                <View className="flex-1 pr-3">
                  <Typography weight="medium">{t("poll.allowMultiple")}</Typography>
                  <Typography type="body-xs" color="muted">{t("poll.allowMultipleHint")}</Typography>
                </View>
                <Switch isSelected={isMultiple} onSelectedChange={setIsMultiple} />
              </View>
              <View className="flex-row items-center justify-between px-4 py-3">
                <View className="flex-1 pr-3">
                  <Typography weight="medium">{t("poll.anonymousVotes")}</Typography>
                  <Typography type="body-xs" color="muted">{t("poll.anonymousVotesHint")}</Typography>
                </View>
                <Switch isSelected={isAnonymous} onSelectedChange={setIsAnonymous} />
              </View>
            </View>
          </ScrollView>

          <View
            className="px-4 pt-2 border-t border-separator bg-background"
            style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
          >
            <Button size="lg" isDisabled={!canSubmit} onPress={() => void handleSubmit()}>
              {busy ? t("common.sending") : t("poll.createSubmit")}
            </Button>
          </View>
        </KeyboardAvoidingView>
      </CanvasBackground>
    </Modal>
  );
}
