import { router } from "expo-router";
import { Alert, Button, Input, Label, Spinner, TextField, Typography, useThemeColor } from "heroui-native";
import { Server } from "lucide-react-native";
import { useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { type TextInputInstance } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutUp, useReducedMotion } from "react-native-reanimated";
import AnimatedPressable from "@/components/AnimatedPressable";
import AuthShell from "@/components/AuthShell";
import { ApiError } from "@/lib/api";
import { haptics } from "@/lib/haptics";
import { getServerUrl } from "@/lib/serverConfig";
import { useAuthStore } from "@/stores/authStore";

export default function LoginScreen(): JSX.Element {
  const { t } = useTranslation();
  const reducedMotion = useReducedMotion();
  const [accentForeground, muted] = useThemeColor(["accent-foreground", "muted"]);
  const login = useAuthStore((s) => s.login);
  const verify2fa = useAuthStore((s) => s.verify2fa);
  const pending2fa = useAuthStore((s) => s.pending2fa);
  const cancelPending2fa = useAuthStore((s) => s.cancelPending2fa);
  const passwordRef = useRef<TextInputInstance>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      haptics.error();
      // 401 = credenciales/código inválidos; cualquier otra cosa muestra lo que dijo el servidor.
      setError(err instanceof ApiError && err.status !== 401 ? err.message : t("login.error"));
    } finally {
      setBusy(false);
    }
  };

  const submitLogin = () => {
    if (!username.trim() || !password || busy) return;
    haptics.tap();
    void run(() => login(username.trim(), password));
  };

  const submitCode = () => {
    if (!code.trim() || busy) return;
    haptics.tap();
    void run(() => verify2fa(code.trim()));
  };

  const host = getServerUrl().replace(/^https?:\/\//, "");

  return (
    <AuthShell
      title={pending2fa ? t("login.twoFactorTitle") : t("login.title")}
      subtitle={pending2fa ? t("login.twoFactorHint") : t("login.subtitle")}
    >
      {pending2fa ? (
        <Animated.View key="otp" entering={reducedMotion ? undefined : FadeIn.duration(180)} exiting={reducedMotion ? undefined : FadeOut.duration(120)}>
          <TextField>
            <Label>{t("login.code")}</Label>
            <Input
              value={code}
              onChangeText={setCode}
              autoFocus
              autoCapitalize="none"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              keyboardType="number-pad"
              returnKeyType="go"
              onSubmitEditing={submitCode}
              className="text-center text-2xl tracking-[8px]"
            />
          </TextField>
        </Animated.View>
      ) : (
        <Animated.View key="creds" entering={reducedMotion ? undefined : FadeIn.duration(180)} exiting={reducedMotion ? undefined : FadeOut.duration(120)} className="gap-4">
          <TextField>
            <Label>{t("login.username")}</Label>
            <Input
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              textContentType="username"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
          </TextField>
          <TextField>
            <Label>{t("login.password")}</Label>
            <Input
              ref={passwordRef}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="password"
              textContentType="password"
              returnKeyType="go"
              onSubmitEditing={submitLogin}
            />
          </TextField>
        </Animated.View>
      )}

      {error && (
        <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(160)} exiting={reducedMotion ? undefined : FadeOutUp.duration(120)}>
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{error}</Alert.Title>
            </Alert.Content>
          </Alert>
        </Animated.View>
      )}

      <Button size="lg" onPress={pending2fa ? submitCode : submitLogin} isDisabled={busy}>
        {busy ? (
          <Spinner size="sm" color={accentForeground} />
        ) : pending2fa ? (
          t("login.verify")
        ) : (
          t("login.submit")
        )}
      </Button>

      {pending2fa ? (
        <Button
          variant="ghost"
          onPress={() => {
            setCode("");
            cancelPending2fa();
          }}
        >
          {t("login.back")}
        </Button>
      ) : (
        <AnimatedPressable
          scaleTo={0.97}
          haptic="tap"
          onPress={() => router.push("/server")}
          accessibilityRole="button"
          accessibilityLabel={t("login.changeServer")}
          className="flex-row items-center justify-center gap-2 py-2.5 rounded-xl active:bg-surface-secondary"
        >
          <Server size={14} color={muted} />
          <Typography type="body-sm" color="muted" truncate>
            {host} · <Typography type="body-sm" className="text-accent">{t("login.changeServer")}</Typography>
          </Typography>
        </AnimatedPressable>
      )}
    </AuthShell>
  );
}
