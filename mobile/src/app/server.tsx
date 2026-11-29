import { router } from "expo-router";
import {
  Alert, Button, Description, Input, Label, Spinner, TextField, useThemeColor,
} from "heroui-native";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import AuthShell from "@/components/AuthShell";
import { haptics } from "@/lib/haptics";
import { serverApi } from "@/lib/endpoints";
import { getServerUrl, normalizeServerUrl, setServerUrl } from "@/lib/serverConfig";
import { useAuthStore } from "@/stores/authStore";

export default function ServerScreen(): JSX.Element {
  const { t } = useTranslation();
  const serverChanged = useAuthStore((s) => s.serverChanged);
  const accentForeground = useThemeColor("accent-foreground");
  const [value, setValue] = useState(getServerUrl());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(false);

  const connect = async () => {
    const url = normalizeServerUrl(value);
    if (!url || checking) return;
    setChecking(true);
    setError(false);
    const previous = getServerUrl();
    try {
      await setServerUrl(url);
      await serverApi.ping();
      haptics.success();
      serverChanged();
      // Al arrancar sin servidor esta es la primera pantalla y no hay a dónde volver.
      if (router.canGoBack()) router.back();
      else router.replace("/login");
    } catch {
      await setServerUrl(previous);
      setError(true);
    } finally {
      setChecking(false);
    }
  };

  return (
    <AuthShell title={t("server.title")} subtitle={t("server.subtitle")}>
      <TextField isInvalid={error}>
        <Label>{t("server.label")}</Label>
        <Input
          value={value}
          onChangeText={setValue}
          placeholder={t("server.placeholder")}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={connect}
        />
        <Description>{t("server.hint")}</Description>
      </TextField>

      {error && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t("server.error")}</Alert.Title>
          </Alert.Content>
        </Alert>
      )}

      <Button size="lg" onPress={connect} isDisabled={checking || !value.trim()}>
        {checking ? <Spinner size="sm" color={accentForeground} /> : t("server.connect")}
      </Button>
    </AuthShell>
  );
}
