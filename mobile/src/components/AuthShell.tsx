import { LinearGradient } from "expo-linear-gradient";
import { Typography } from "heroui-native";
import { MessageCircle } from "lucide-react-native";
import type { JSX, ReactNode } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CanvasBackground from "@/components/CanvasBackground";
import CanvasPanel from "@/components/CanvasPanel";

interface Props {
  title: string;
  subtitle?: string;
  children: ReactNode;
}

/** Marco común de servidor/login: marca arriba, tarjeta flotante con el formulario. */
export default function AuthShell({ title, subtitle, children }: Props): JSX.Element {
  const insets = useSafeAreaInsets();
  return (
    <CanvasBackground>
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="flex-grow justify-center px-6 gap-8"
          contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
        >
          <Animated.View entering={FadeInDown.duration(500)} className="items-center gap-4">
            <LinearGradient
              colors={["#6775EE", "#4B53C5"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ width: 72, height: 72, borderRadius: 24, alignItems: "center", justifyContent: "center" }}
            >
              <MessageCircle color="#FFFFFF" size={34} strokeWidth={2.2} />
            </LinearGradient>
            <Typography className="font-display-semibold text-[34px] tracking-tight text-foreground">EchoChat</Typography>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(120).duration(500)}>
            <CanvasPanel elevation={2} className="gap-5 p-6">
              <View className="gap-1">
                <Typography className="font-display text-2xl text-foreground">{title}</Typography>
                {subtitle ? <Typography color="muted">{subtitle}</Typography> : null}
              </View>
              {children}
            </CanvasPanel>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </CanvasBackground>
  );
}
