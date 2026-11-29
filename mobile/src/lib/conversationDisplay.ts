import type { TFunction } from "i18next";
import type { ConversationResponse } from "@shared/types/conversation";

/** Nombre a mostrar: en directos, el del otro usuario (igual que la web). */
export function conversationName(c: ConversationResponse, t: TFunction): string {
  if (c.type === "direct") return c.display_name || c.other_username || t("chats.untitled");
  return c.name || t("chats.untitled");
}

export function conversationAvatarUrl(c: ConversationResponse): string | null {
  return c.type === "direct" ? c.other_avatar_url : c.avatar_url;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}

/** Texto de un mensaje para la vista previa o para tipos que todavía no se renderizan. */
export function messageSummary(type: string | null, body: string | null, t: TFunction): string {
  if (type === "deleted_placeholder") return t("messageTypes.deleted");
  if ((type === "text" || type === "forwarded" || !type) && body) return body;
  if (type && t(`messageTypes.${type}`, { defaultValue: "" })) return t(`messageTypes.${type}`);
  return body ?? "";
}
