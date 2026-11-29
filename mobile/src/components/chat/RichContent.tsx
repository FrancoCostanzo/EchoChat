import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Spinner, Typography, useThemeColor } from "heroui-native";
import { Check, Copy, ExternalLink, MapPin, MessageCircle } from "lucide-react-native";
import { memo, useEffect, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Linking, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, withSpring } from "react-native-reanimated";
import type { UserResponse } from "@shared/types/user";
import AnimatedPressable from "@/components/AnimatedPressable";
import ConversationAvatar from "@/components/ConversationAvatar";
import { usersApi } from "@/lib/endpoints";
import { haptics } from "@/lib/haptics";
import { useChatStore, type ChatMessage } from "@/stores/chatStore";

/** Tipos que se dibujan con una tarjeta propia en vez de texto. */
export const RICH_TYPES = new Set(["poll", "location", "contact", "code"]);

// ── Encuesta ─────────────────────────────────────────────────────────────

function PollBar({ ratio, own, voted }: { ratio: number; own: boolean; voted: boolean }): JSX.Element {
  // scaleX desde la izquierda: se anima en el hilo de UI sin recalcular layout.
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: withSpring(ratio, { damping: 20 }) }] }));
  const color = own ? (voted ? "bg-white/45" : "bg-white/20") : voted ? "bg-accent/40" : "bg-accent/15";
  return (
    <Animated.View
      className={`absolute left-0 top-0 bottom-0 right-0 rounded-xl ${color}`}
      style={[{ transformOrigin: "left center" }, style]}
    />
  );
}

const PollCard = memo(function PollCard({
  message,
  own,
  currentUserId,
}: {
  message: ChatMessage;
  own: boolean;
  currentUserId: string | null;
}): JSX.Element | null {
  const { t } = useTranslation();
  const votePoll = useChatStore((s) => s.votePoll);
  const closePoll = useChatStore((s) => s.closePoll);
  const [busy, setBusy] = useState(false);
  const poll = message.poll;
  if (!poll) return null;

  const canClose = !poll.is_closed && !!currentUserId && message.sender_id === currentUserId;
  const fg = own ? "text-white" : "text-foreground";
  const muted = own ? "text-white/70" : "text-muted";

  const handleClose = () => {
    Alert.alert(t("poll.closeConfirmTitle"), t("poll.closeConfirmBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("poll.closeAction"),
        style: "destructive",
        onPress: () => {
          setBusy(true);
          void closePoll(message)
            .then(() => haptics.success())
            .catch(() => haptics.error())
            .finally(() => setBusy(false));
        },
      },
    ]);
  };

  const toggle = async (optionId: string) => {
    if (poll.is_closed || busy) return;
    haptics.tap();
    const mine = poll.options.filter((o) => o.voted).map((o) => o.id);
    const next = poll.is_multiple
      ? mine.includes(optionId)
        ? mine.filter((id) => id !== optionId)
        : [...mine, optionId]
      : mine.includes(optionId)
        ? []
        : [optionId];
    setBusy(true);
    try {
      await votePoll(message, next);
    } catch {
      // El servidor rechazó el voto (encuesta cerrada en el medio): queda como estaba.
    } finally {
      setBusy(false);
    }
  };

  return (
    <View className="gap-2 py-1" style={{ minWidth: 230 }}>
      <Typography weight="bold" className={fg}>
        {poll.question}
      </Typography>
      <Typography type="body-xs" className={muted}>
        {[
          poll.is_multiple ? t("poll.multiple") : t("poll.single"),
          poll.is_anonymous ? t("poll.anonymous") : null,
          poll.is_closed ? t("poll.closed") : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </Typography>
      {poll.options.map((option) => {
        const ratio = poll.total_votes > 0 ? option.vote_count / poll.total_votes : 0;
        return (
          <Pressable
            key={option.id}
            onPress={() => void toggle(option.id)}
            disabled={poll.is_closed}
            accessibilityRole={poll.is_multiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: option.voted }}
            className={`overflow-hidden rounded-xl border ${own ? "border-white/25" : "border-border"}`}
          >
            {poll.has_voted || poll.is_closed ? <PollBar ratio={ratio} own={own} voted={option.voted} /> : null}
            <View className="flex-row items-center gap-2 px-3 py-2.5">
              <View
                className={`w-5 h-5 items-center justify-center border-2 ${poll.is_multiple ? "rounded-md" : "rounded-full"} ${
                  option.voted ? (own ? "bg-white border-white" : "bg-accent border-accent") : own ? "border-white/60" : "border-muted"
                }`}
              >
                {option.voted ? <Check size={12} strokeWidth={3} color={own ? "#5A64EA" : "#FFFFFF"} /> : null}
              </View>
              <Typography type="body-sm" weight="medium" className={`flex-1 ${fg}`}>
                {option.text}
              </Typography>
              {poll.has_voted || poll.is_closed ? (
                <Typography type="body-xs" weight="semibold" className={muted}>
                  {Math.round(ratio * 100)}%
                </Typography>
              ) : null}
            </View>
          </Pressable>
        );
      })}
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Typography type="body-xs" className={muted}>
            {t("poll.votes", { count: poll.total_votes })}
          </Typography>
          {busy ? <Spinner size="sm" /> : null}
        </View>
        {canClose && (
          <AnimatedPressable
            scaleTo={0.94}
            haptic="tap"
            disabled={busy}
            onPress={handleClose}
            hitSlop={8}
            className={`rounded-lg px-2 py-0.5 ${own ? "bg-white/15" : "bg-surface-secondary"}`}
          >
            <Typography type="body-xs" weight="semibold" className={fg}>
              {t("poll.closeAction")}
            </Typography>
          </AnimatedPressable>
        )}
      </View>
    </View>
  );
});

// ── Ubicación ────────────────────────────────────────────────────────────
// Mismo mapa estático que la web (frontend/src/components/conversation/LocationMap.tsx):
// 3×3 tiles de OpenStreetMap corridos para que el pin quede al centro.

const TILE = 256;
const ZOOM = 15;
const MAP_W = 240;
const MAP_H = 130;

function toTile(lat: number, lng: number) {
  const n = 2 ** ZOOM;
  const rad = (lat * Math.PI) / 180;
  return {
    x: ((lng + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n,
  };
}

const LocationCard = memo(function LocationCard({
  lat, lng, label, own,
}: { lat: number; lng: number; label: string | null; own: boolean }): JSX.Element {
  const { t } = useTranslation();
  const accent = useThemeColor("accent");
  const { x, y } = toTile(lat, lng);
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const px = (x - tx + 1) * TILE;
  const py = (y - ty + 1) * TILE;
  const coords = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  const link = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

  return (
    <Pressable
      onPress={() => void Linking.openURL(link).catch(() => {})}
      accessibilityRole="link"
      accessibilityLabel={t("location.open")}
      className="overflow-hidden rounded-2xl my-0.5"
      style={{ width: MAP_W }}
    >
      <View className="overflow-hidden bg-surface-tertiary" style={{ width: MAP_W, height: MAP_H }}>
        <View style={{ position: "absolute", width: TILE * 3, left: MAP_W / 2 - px, top: MAP_H / 2 - py, flexDirection: "row", flexWrap: "wrap" }}>
          {[-1, 0, 1].flatMap((dy) =>
            [-1, 0, 1].map((dx) => (
              <Image
                key={`${dx}:${dy}`}
                source={{ uri: `https://tile.openstreetmap.org/${ZOOM}/${tx + dx}/${ty + dy}.png` }}
                style={{ width: TILE, height: TILE }}
              />
            )),
          )}
        </View>
        <View style={{ position: "absolute", left: MAP_W / 2 - 15, top: MAP_H / 2 - 30 }}>
          <MapPin size={30} color="#FFFFFF" fill="#EF4444" />
        </View>
        <Typography className="absolute bottom-0.5 right-1 text-[9px] text-black/70 bg-white/75 px-1 rounded">© OpenStreetMap</Typography>
      </View>
      <View className={`flex-row items-center gap-2 px-2.5 py-2 ${own ? "bg-black/15" : "bg-surface-secondary"}`}>
        <MapPin size={14} color={own ? "#FFFFFF" : accent} />
        <View className="flex-1">
          {label ? (
            <Typography type="body-sm" weight="semibold" className={own ? "text-white" : "text-foreground"} truncate>
              {label}
            </Typography>
          ) : null}
          <Typography type="body-xs" className={own ? "text-white/75" : "text-muted"} truncate>
            {coords}
          </Typography>
        </View>
        <ExternalLink size={13} color={own ? "#FFFFFF" : accent} />
      </View>
    </Pressable>
  );
});

// ── Contacto compartido ──────────────────────────────────────────────────

// Un contacto puede aparecer en varios mensajes: se pide una vez por sesión (como la web).
const userCache = new Map<string, Promise<UserResponse | null>>();

function loadUser(id: string): Promise<UserResponse | null> {
  let promise = userCache.get(id);
  if (!promise) {
    promise = usersApi.getById(id).then((r) => r.data).catch(() => null);
    userCache.set(id, promise);
  }
  return promise;
}

const ContactCard = memo(function ContactCard({
  userId, fallbackName, own, currentUserId,
}: { userId: string; fallbackName: string | null; own: boolean; currentUserId: string | null }): JSX.Element {
  const { t } = useTranslation();
  const accent = useThemeColor("accent");
  const createConversation = useChatStore((s) => s.createConversation);
  const [user, setUser] = useState<UserResponse | null | undefined>(undefined);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    let alive = true;
    void loadUser(userId).then((u) => alive && setUser(u));
    return () => {
      alive = false;
    };
  }, [userId]);

  const name = user?.display_name || user?.username || fallbackName || t("contactShare.unknown");
  const subtitle = user ? [user.job_title, user.department].filter(Boolean).join(" · ") || `@${user.username}` : null;
  const canMessage = !!user && user.id !== currentUserId && user.status !== "deleted";

  const open = async () => {
    setOpening(true);
    try {
      const id = await createConversation({ type: "direct", member_ids: [userId] });
      router.push({ pathname: "/chat/[id]", params: { id } });
    } catch {
      // Sin permiso para escribirle: el botón queda como estaba.
    } finally {
      setOpening(false);
    }
  };

  return (
    <View className={`rounded-2xl my-0.5 overflow-hidden ${own ? "bg-black/15" : "bg-surface-secondary"}`} style={{ width: 240 }}>
      <View className="flex-row items-center gap-3 p-3">
        <ConversationAvatar name={name} url={user?.avatar_url ?? null} presence={user?.presence} />
        <View className="flex-1">
          <Typography weight="semibold" className={own ? "text-white" : "text-foreground"} truncate>
            {name}
          </Typography>
          {subtitle ? (
            <Typography type="body-xs" className={own ? "text-white/75" : "text-muted"} truncate>
              {subtitle}
            </Typography>
          ) : null}
        </View>
      </View>
      {canMessage && (
        <AnimatedPressable
          scaleTo={0.97}
          haptic="tap"
          onPress={() => void open()}
          disabled={opening}
          className={`flex-row items-center justify-center gap-2 py-2.5 border-t ${own ? "border-white/20" : "border-border"}`}
        >
          {opening ? <Spinner size="sm" /> : <MessageCircle size={16} color={own ? "#FFFFFF" : accent} />}
          <Typography type="body-sm" weight="semibold" className={own ? "text-white" : "text-accent"}>
            {t("contactShare.message")}
          </Typography>
        </AnimatedPressable>
      )}
    </View>
  );
});

// ── Código ───────────────────────────────────────────────────────────────

const CodeCard = memo(function CodeCard({ body, language }: { body: string; language: string }): JSX.Element {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(body);
    haptics.success();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  // Siempre "consola" oscura, en los dos temas, como CodeMessage.tsx de la web.
  return (
    <View className="rounded-2xl overflow-hidden my-0.5 border border-white/10" style={{ minWidth: 240, backgroundColor: "#0E1020" }}>
      <View className="flex-row items-center justify-between px-3 py-1.5 border-b border-white/10">
        <Typography type="body-xs" weight="semibold" className="text-white/70 uppercase tracking-wider">
          {t(`code.lang.${language}`, { defaultValue: language })}
        </Typography>
        <Pressable onPress={() => void copy()} hitSlop={8} className="flex-row items-center gap-1" accessibilityLabel={t("chat.copy")}>
          {copied ? <Check size={13} color="#3DDC97" /> : <Copy size={13} color="rgba(255,255,255,0.7)" />}
          <Typography type="body-xs" className={copied ? "text-[#3DDC97]" : "text-white/70"}>
            {copied ? t("code.copied") : t("chat.copy")}
          </Typography>
        </Pressable>
      </View>
      <Typography className="font-mono text-[13px] leading-[19px] text-white/95 px-3 py-2.5" selectable>
        {body}
      </Typography>
    </View>
  );
});

// ── Punto de entrada ─────────────────────────────────────────────────────

/** Dibuja el contenido de un mensaje enriquecido (encuesta, ubicación, contacto, código). */
export default function RichContent({
  message, own, currentUserId,
}: { message: ChatMessage; own: boolean; currentUserId: string | null }): JSX.Element | null {
  const meta = (message.metadata ?? {}) as Record<string, unknown>;
  switch (message.type) {
    case "poll":
      return <PollCard message={message} own={own} currentUserId={currentUserId} />;
    case "location":
      return typeof meta.lat === "number" && typeof meta.lng === "number" ? (
        <LocationCard lat={meta.lat} lng={meta.lng} label={typeof meta.label === "string" ? meta.label : null} own={own} />
      ) : null;
    case "contact":
      return typeof meta.user_id === "string" ? (
        <ContactCard userId={meta.user_id} fallbackName={message.body} own={own} currentUserId={currentUserId} />
      ) : null;
    case "code":
      return <CodeCard body={message.body ?? ""} language={typeof meta.language === "string" ? meta.language : "plaintext"} />;
    default:
      return null;
  }
}
