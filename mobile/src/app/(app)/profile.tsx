import { router } from "expo-router";
import { Button, Input, Label, Spinner, TextField, Typography, useThemeColor } from "heroui-native";
import { Camera } from "lucide-react-native";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CanvasBackground from "@/components/CanvasBackground";
import CanvasPanel from "@/components/CanvasPanel";
import ConversationAvatar from "@/components/ConversationAvatar";
import StackHeader from "@/components/StackHeader";
import { haptics } from "@/lib/haptics";
import { pickFromGallery } from "@/lib/pickers";
import { useAuthStore } from "@/stores/authStore";

/** Mismo límite que el backend para el mensaje de estado (auth.dto.ts). */
const STATUS_MAX = 200;

/** Editar perfil: foto, nombre, datos laborales y mensaje de estado. */
export default function ProfileScreen(): JSX.Element {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const accentForeground = useThemeColor("accent-foreground");
  const user = useAuthStore((s) => s.user);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const uploadAvatar = useAuthStore((s) => s.uploadAvatar);

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [jobTitle, setJobTitle] = useState(user?.job_title ?? "");
  const [department, setDepartment] = useState(user?.department ?? "");
  const [extension, setExtension] = useState(user?.phone_extension ?? "");
  const [status, setStatus] = useState(user?.presence_message ?? "");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = displayName || user?.username || "";

  const changePhoto = async () => {
    setError(null);
    try {
      const [file] = await pickFromGallery(1);
      if (!file) return;
      if (!file.mimeType.startsWith("image/")) {
        setError(t("profile.photoOnlyImages"));
        return;
      }
      setUploading(true);
      await uploadAvatar(file);
      haptics.success();
    } catch {
      setError(t("profile.photoError"));
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!displayName.trim()) {
      setError(t("profile.nameRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateProfile({
        display_name: displayName.trim(),
        job_title: jobTitle.trim() || null,
        department: department.trim() || null,
        phone_extension: extension.trim() || null,
        presence_message: status.trim() || null,
      });
      haptics.success();
      router.back();
    } catch {
      setError(t("profile.saveError"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <CanvasBackground>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1">
        <StackHeader title={t("profile.title")} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="px-4 gap-4"
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        >
          <View className="items-center gap-2 py-2">
            {/* Pressable común: ver el comentario en settings.tsx sobre Avatar + Reanimated. */}
            <Pressable
              onPress={() => {
                haptics.tap();
                void changePhoto();
              }}
              accessibilityRole="button"
              accessibilityLabel={t("profile.changePhoto")}
              className="active:opacity-80"
            >
              <View>
                <ConversationAvatar name={name} url={user?.avatar_url ?? null} size="lg" />
                <View className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-accent items-center justify-center border-2 border-background">
                  {uploading ? <Spinner size="sm" color={accentForeground} /> : <Camera size={15} color={accentForeground} />}
                </View>
              </View>
            </Pressable>
            <Typography type="body-sm" color="muted">
              @{user?.username}
            </Typography>
          </View>

          <CanvasPanel className="gap-4 p-4">
            <TextField isRequired>
              <Label>{t("profile.displayName")}</Label>
              <Input value={displayName} onChangeText={setDisplayName} maxLength={100} />
            </TextField>
            <TextField>
              <Label>{t("profile.status")}</Label>
              <Input value={status} onChangeText={setStatus} placeholder={t("profile.statusPlaceholder")} maxLength={STATUS_MAX} />
            </TextField>
          </CanvasPanel>

          <CanvasPanel className="gap-4 p-4">
            <TextField>
              <Label>{t("profile.jobTitle")}</Label>
              <Input value={jobTitle} onChangeText={setJobTitle} maxLength={100} />
            </TextField>
            <TextField>
              <Label>{t("profile.department")}</Label>
              <Input value={department} onChangeText={setDepartment} maxLength={100} />
            </TextField>
            <TextField>
              <Label>{t("profile.extension")}</Label>
              <Input value={extension} onChangeText={setExtension} keyboardType="phone-pad" maxLength={20} />
            </TextField>
          </CanvasPanel>

          {error && (
            <Typography type="body-sm" className="text-danger px-1">
              {error}
            </Typography>
          )}

          <Button size="lg" onPress={() => void save()} isDisabled={saving}>
            {saving ? <Spinner size="sm" color={accentForeground} /> : t("profile.save")}
          </Button>
        </ScrollView>
      </KeyboardAvoidingView>
    </CanvasBackground>
  );
}
