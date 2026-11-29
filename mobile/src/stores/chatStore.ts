import AsyncStorage from "@react-native-async-storage/async-storage";
import { AppState } from "react-native";
import { create } from "zustand";
import type { ConversationResponse, CreateConversationRequest, MemberResponse } from "@shared/types/conversation";
import type { LinkPreview, MessageReaction, MessageResponse } from "@shared/types/message";
import type { CreatePollRequest, PollResponse } from "@shared/types/poll";
import type { UserStickerResponse } from "@shared/types/sticker";
import type { UploadFile } from "@/lib/api";
import { conversationsApi, messagesApi, pollsApi, stickersApi, storageApi } from "@/lib/endpoints";
import type { GiphyGif } from "@/lib/giphy";
import { detectBodyFormat } from "@/lib/markdown";
import { setActiveConversationForPush } from "@/lib/push";
import { getSocket } from "@/lib/socket";
import { useAuthStore } from "@/stores/authStore";

/**
 * Estado de chats de la app móvil: un recorte de frontend/src/stores/chatStore.ts
 * con lo que usa la fase 1 (mensajes, acuses, typing, presencia, reacciones,
 * edición, borradores y envío optimista).
 */

/** Un mensaje en pantalla. Los que todavía no confirmó el servidor llevan `_status`. */
export type ChatMessage = MessageResponse & {
  _localId?: string;
  /** Key estable que sobrevive al cambio `_localId` → `id` real sin desmontar la burbuja. */
  _stableKey?: string;
  /** True sólo para mensajes recién enviados o llegados por socket (habilita entrada suave). */
  _animateIn?: boolean;
  _status?: "sending" | "failed";
  /** Archivos elegidos en el teléfono que este mensaje temporal todavía está subiendo. */
  _localFiles?: UploadFile[];
  /** Ids de storage de los que ya subieron (para reintentar sin repetir). */
  _uploadedIds?: string[];
  /** Avance total de la subida, de 0 a 1. */
  _progress?: number;
};

/** Mismo criterio que la web (ConversationPage.handleFileSend) para `object_type`. */
function objectTypeFor(mimeType: string): string {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("audio/")) return "audio";
  return "document";
}

type TypingMap = Record<string, Record<string, string>>;

const PAGE_SIZE = 40;
const DRAFTS_KEY = "echochat_drafts";
/** Igual que la web: un ping por minuto de actividad alcanza con el timeout de 5 min del servidor. */
const ACTIVITY_PING_MS = 60_000;

interface ChatState {
  userId: string | null;
  conversations: ConversationResponse[];
  loadingConversations: boolean;
  messages: Record<string, ChatMessage[]>;
  hasMore: Record<string, boolean>;
  loadingOlder: Record<string, boolean>;
  typing: TypingMap;
  /** { userId: presence } — fuente en vivo para contactos y miembros de grupos. */
  onlineUsers: Record<string, string>;
  pinned: Record<string, MessageResponse | null>;
  members: Record<string, MemberResponse[]>;
  drafts: Record<string, string>;
  activeConversationId: string | null;

  loadConversations: () => Promise<void>;
  openConversation: (id: string) => Promise<void>;
  loadOlder: (id: string) => Promise<void>;
  closeConversation: () => void;
  loadMembers: (id: string) => Promise<void>;
  sendText: (conversationId: string, body: string, replyTo?: ChatMessage | null) => Promise<void>;
  /** Texto y/o adjuntos locales: aparece al instante, sube los archivos y después envía. */
  sendMessage: (conversationId: string, body: string, files: UploadFile[], replyTo?: ChatMessage | null) => Promise<void>;
  retrySend: (conversationId: string, localId: string) => Promise<void>;
  discardFailed: (conversationId: string, localId: string) => void;
  editMessage: (message: ChatMessage, body: string) => Promise<void>;
  deleteMessage: (message: ChatMessage) => Promise<void>;
  toggleReaction: (message: ChatMessage, emoji: string) => Promise<void>;
  /** Votar (o cambiar el voto) en una encuesta; `[]` retira el voto. */
  votePoll: (message: ChatMessage, optionIds: string[]) => Promise<void>;
  /** Crea una encuesta en la conversación. */
  createPoll: (data: CreatePollRequest) => Promise<MessageResponse>;
  /** Cierra una encuesta abierta (autor o admin/mod). */
  closePoll: (message: ChatMessage) => Promise<void>;
  /** Fija un mensaje en la conversación (optimista con rollback). */
  pinMessage: (conversationId: string, message: ChatMessage) => Promise<void>;
  /** Quita el mensaje fijado de la conversación (optimista con rollback). */
  unpinMessage: (conversationId: string, messageId: string) => Promise<void>;
  /** Guarda o quita de guardados un mensaje (optimista con rollback). */
  toggleSaveMessage: (message: ChatMessage) => Promise<boolean>;
  /** Envía un fragmento de código con lenguaje. */
  sendCode: (conversationId: string, code: string, language: string, replyTo?: ChatMessage | null) => Promise<void>;
  /** Comparte una tarjeta de contacto. */
  sendContact: (
    conversationId: string,
    user: { id: string; username: string; display_name?: string | null },
    replyTo?: ChatMessage | null,
  ) => Promise<void>;
  /** Envía un sticker personal guardado. */
  sendSticker: (conversationId: string, sticker: UserStickerResponse, replyTo?: ChatMessage | null) => Promise<void>;
  /** Envía un GIF de Giphy. */
  sendGif: (conversationId: string, gif: GiphyGif, replyTo?: ChatMessage | null) => Promise<void>;
  /** Reenvía un mensaje a otras conversaciones (endpoint /messages/:id/forward). */
  forwardMessage: (message: ChatMessage, conversationIds: string[]) => Promise<void>;
  emitTyping: (conversationId: string, isTyping: boolean) => void;
  setDraft: (conversationId: string, text: string) => void;
  /** Crea (o reutiliza, el backend no duplica directos) una conversación y la suma a la lista. */
  createConversation: (data: CreateConversationRequest) => Promise<string>;
  /** Silenciar / fijar desde la lista o el detalle. Optimista: vuelve atrás si falla. */
  updateMemberPrefs: (conversationId: string, patch: { is_muted?: boolean; is_pinned?: boolean }) => Promise<void>;
  leaveConversation: (conversationId: string) => Promise<void>;
  attach: (userId: string) => () => void;
  reset: () => void;
}

function sortConversations(list: ConversationResponse[]): ConversationResponse[] {
  return [...list].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
    return (b.last_message_at ?? "").localeCompare(a.last_message_at ?? "");
  });
}

function upsert(list: ChatMessage[] = [], message: ChatMessage): ChatMessage[] {
  const index = list.findIndex((m) => m.id === message.id);
  if (index === -1) return [...list, message];
  const next = [...list];
  next[index] = { ...next[index], ...message };
  return next;
}

function patchMessage(
  messages: Record<string, ChatMessage[]>,
  conversationId: string | undefined,
  messageId: string,
  patch: Partial<ChatMessage>,
): Record<string, ChatMessage[]> {
  const ids = conversationId ? [conversationId] : Object.keys(messages);
  const next = { ...messages };
  for (const id of ids) {
    const list = next[id];
    if (!list?.some((m) => m.id === messageId)) continue;
    next[id] = list.map((m) => (m.id === messageId ? { ...m, ...patch } : m));
  }
  return next;
}

let localSeq = 0;
let draftTimer: ReturnType<typeof setTimeout> | null = null;

export const useChatStore = create<ChatState>()((set, get) => {
  /** Emite leído para mensajes ajenos (acuses para el que envió) y baja el contador. */
  function markRead(conversationId: string, list: ChatMessage[]) {
    const { userId } = get();
    const ids = list.filter((m) => m.sender_id !== userId && !m._localId).map((m) => m.id);
    if (ids.length) getSocket()?.emit("messages:read", { conversationId, messageIds: ids });
    const last = list[list.length - 1];
    if (last && !last._localId) void conversationsApi.markAsRead(conversationId, last.id).catch(() => {});
  }

  function bumpConversation(message: ChatMessage, unreadDelta: number) {
    set((s) => ({
      conversations: sortConversations(
        s.conversations.map((c) =>
          c.id === message.conversation_id
            ? {
                ...c,
                last_message_at: message.sent_at,
                last_message_id: message.id,
                last_message_body: message.body,
                last_message_type: message.type,
                unread_count: unreadDelta ? c.unread_count + unreadDelta : c.unread_count,
              }
            : c,
        ),
      ),
    }));
  }

  function patchLocal(conversationId: string, localId: string, patch: Partial<ChatMessage>) {
    set((s) => ({
      messages: {
        ...s.messages,
        [conversationId]: (s.messages[conversationId] ?? []).map((m) => (m._localId === localId ? { ...m, ...patch } : m)),
      },
    }));
  }

  /** Sube los adjuntos que falten de un mensaje temporal y devuelve todos los ids. */
  async function uploadPending(conversationId: string, localId: string, files: UploadFile[], done: string[]): Promise<string[]> {
    const ids = [...done];
    for (let i = ids.length; i < files.length; i++) {
      const file = files[i];
      const { data } = await storageApi.upload(file, objectTypeFor(file.mimeType), (ratio) =>
        patchLocal(conversationId, localId, { _progress: (i + ratio) / files.length }),
      );
      ids.push(data.id);
      // Se guarda en cada paso: un reintento no vuelve a subir lo que ya subió.
      patchLocal(conversationId, localId, { _uploadedIds: [...ids] });
    }
    return ids;
  }

  async function deliver(conversationId: string, localId: string) {
    const pending = get().messages[conversationId]?.find((m) => m._localId === localId);
    if (!pending) return;
    try {
      const files = pending._localFiles ?? [];
      const attachmentIds = files.length
        ? await uploadPending(conversationId, localId, files, pending._uploadedIds ?? [])
        : [];
      const { data } = await messagesApi.send({
        conversation_id: conversationId,
        type: files.length ? "media" : "text",
        ...(pending.body ? { body: pending.body, body_format: detectBodyFormat(pending.body) } : {}),
        reply_to_id: pending.reply_to_id,
        ...(attachmentIds.length ? { attachment_ids: attachmentIds } : {}),
      });
      set((s) => {
        const list = s.messages[conversationId] ?? [];
        const existing = list.find((m) => m.id === data.id);
        // Si el socket ya reconcilió el mensaje real, conservar su `_stableKey`.
        const next = existing
          ? list
              .filter((m) => m._localId !== localId)
              .map((m) => (m.id === data.id ? { ...(data as ChatMessage), _stableKey: existing._stableKey ?? localId } : m))
          : list.map((m) => (m._localId === localId ? { ...(data as ChatMessage), _stableKey: localId } : m));
        return { messages: { ...s.messages, [conversationId]: next } };
      });
      bumpConversation(data, 0);
    } catch {
      set((s) => ({
        messages: {
          ...s.messages,
          [conversationId]: (s.messages[conversationId] ?? []).map((m) =>
            m._localId === localId ? { ...m, _status: "failed" as const } : m,
          ),
        },
      }));
    }
  }

  return {
    userId: null,
    conversations: [],
    loadingConversations: false,
    messages: {},
    hasMore: {},
    loadingOlder: {},
    typing: {},
    onlineUsers: {},
    pinned: {},
    members: {},
    drafts: {},
    activeConversationId: null,

    loadConversations: async () => {
      set({ loadingConversations: true });
      try {
        const { data } = await conversationsApi.list(100);
        set({ conversations: sortConversations(data) });
      } finally {
        set({ loadingConversations: false });
      }
    },

    openConversation: async (id) => {
      // Mientras se mira este chat, sus avisos push no se muestran como banner.
      setActiveConversationForPush(id);
      set((s) => ({
        activeConversationId: id,
        conversations: s.conversations.map((c) => (c.id === id ? { ...c, unread_count: 0 } : c)),
      }));
      const [{ data }, pinned] = await Promise.all([
        messagesApi.getByConversation(id, { limit: PAGE_SIZE }),
        messagesApi.getPinned(id).catch(() => ({ data: null })),
      ]);
      set((s) => {
        // Conserva los temporales que todavía no confirmó el servidor.
        const pending = (s.messages[id] ?? []).filter((m) => m._localId);
        return {
          messages: { ...s.messages, [id]: [...(data as ChatMessage[]), ...pending] },
          hasMore: { ...s.hasMore, [id]: data.length >= PAGE_SIZE },
          pinned: { ...s.pinned, [id]: pinned.data },
        };
      });
      markRead(id, data);
    },

    loadOlder: async (id) => {
      const { hasMore, loadingOlder, messages } = get();
      const oldest = messages[id]?.find((m) => !m._localId);
      if (!hasMore[id] || loadingOlder[id] || !oldest) return;
      set((s) => ({ loadingOlder: { ...s.loadingOlder, [id]: true } }));
      try {
        const { data } = await messagesApi.getByConversation(id, {
          cursor: oldest.id,
          direction: "before",
          limit: PAGE_SIZE,
        });
        set((s) => {
          const current = s.messages[id] ?? [];
          const known = new Set(current.map((m) => m.id));
          return {
            messages: { ...s.messages, [id]: [...(data as ChatMessage[]).filter((m) => !known.has(m.id)), ...current] },
            hasMore: { ...s.hasMore, [id]: data.length >= PAGE_SIZE },
          };
        });
      } finally {
        set((s) => ({ loadingOlder: { ...s.loadingOlder, [id]: false } }));
      }
    },

    closeConversation: () => {
      setActiveConversationForPush(null);
      set({ activeConversationId: null });
    },

    loadMembers: async (id) => {
      if (get().members[id]) return;
      const { data } = await conversationsApi.getMembers(id);
      set((s) => ({ members: { ...s.members, [id]: data } }));
    },

    sendText: (conversationId, body, replyTo) => get().sendMessage(conversationId, body, [], replyTo),

    sendMessage: async (conversationId, body, files, replyTo) => {
      const { userId } = get();
      const localId = `local-${Date.now()}-${++localSeq}`;
      const temp = {
        id: localId,
        _localId: localId,
        _stableKey: localId,
        _animateIn: true,
        _status: "sending",
        _localFiles: files.length ? files : undefined,
        _progress: files.length ? 0 : undefined,
        conversation_id: conversationId,
        sender_id: userId,
        type: files.length ? "media" : "text",
        body: body || null,
        body_format: detectBodyFormat(body),
        reply_to_id: replyTo?.id ?? null,
        reply_to_body: replyTo?.body ?? null,
        reply_to_type: replyTo?.type ?? null,
        reply_to_sender: replyTo ? (replyTo.sender_display_name ?? replyTo.sender_username ?? null) : null,
        thread_id: null,
        thread_count: 0,
        forwarded_from_id: null,
        is_edited: false,
        edited_at: null,
        is_deleted: false,
        link_preview: null,
        metadata: null,
        sent_at: new Date().toISOString(),
        attachments: [],
        reactions: [],
        delivered_count: 0,
        read_count: 0,
        is_saved: false,
        saved_note: null,
      } satisfies ChatMessage;
      set((s) => ({
        messages: { ...s.messages, [conversationId]: [...(s.messages[conversationId] ?? []), temp] },
      }));
      get().setDraft(conversationId, "");
      await deliver(conversationId, localId);
    },

    retrySend: async (conversationId, localId) => {
      set((s) => ({
        messages: {
          ...s.messages,
          [conversationId]: (s.messages[conversationId] ?? []).map((m) =>
            m._localId === localId ? { ...m, _status: "sending" as const } : m,
          ),
        },
      }));
      await deliver(conversationId, localId);
    },

    discardFailed: (conversationId, localId) =>
      set((s) => ({
        messages: {
          ...s.messages,
          [conversationId]: (s.messages[conversationId] ?? []).filter((m) => m._localId !== localId),
        },
      })),

    editMessage: async (message, body) => {
      const { data } = await messagesApi.edit(message.id, { body, body_format: detectBodyFormat(body) });
      set((s) => ({ messages: patchMessage(s.messages, message.conversation_id, message.id, data) }));
    },

    deleteMessage: async (message) => {
      const { data } = await messagesApi.delete(message.id);
      set((s) => ({
        messages: patchMessage(s.messages, message.conversation_id, message.id, { ...data, is_deleted: true }),
      }));
    },

    toggleReaction: async (message, emoji) => {
      const { userId } = get();
      const mine = message.reactions.find((r) => r.emoji === emoji)?.user_ids.includes(userId ?? "");
      const { data } = mine
        ? await messagesApi.removeReaction(message.id, emoji)
        : await messagesApi.addReaction(message.id, emoji);
      set((s) => ({ messages: patchMessage(s.messages, message.conversation_id, message.id, { reactions: data }) }));
    },

    votePoll: async (message, optionIds) => {
      const pollId = message.poll?.id;
      if (!pollId) return;
      const { data } = optionIds.length ? await pollsApi.vote(pollId, optionIds) : await pollsApi.retract(pollId);
      set((s) => ({ messages: patchMessage(s.messages, message.conversation_id, message.id, { poll: data }) }));
    },

    createPoll: async (data) => {
      const { data: msg } = await pollsApi.create(data);
      set((s) => ({
        messages: {
          ...s.messages,
          [data.conversation_id]: upsert(s.messages[data.conversation_id], { ...(msg as ChatMessage), _animateIn: true }),
        },
      }));
      bumpConversation(msg, 0);
      return msg;
    },

    closePoll: async (message) => {
      const pollId = message.poll?.id;
      if (!pollId) return;
      const { data } = await pollsApi.close(pollId);
      set((s) => ({ messages: patchMessage(s.messages, message.conversation_id, message.id, { poll: data }) }));
    },

    pinMessage: async (conversationId, message) => {
      const prev = get().pinned[conversationId] ?? null;
      set((s) => ({ pinned: { ...s.pinned, [conversationId]: message } }));
      try {
        await messagesApi.pin(conversationId, message.id);
      } catch (err) {
        set((s) => ({ pinned: { ...s.pinned, [conversationId]: prev } }));
        throw err;
      }
    },

    unpinMessage: async (conversationId, messageId) => {
      const prev = get().pinned[conversationId] ?? null;
      set((s) => ({ pinned: { ...s.pinned, [conversationId]: null } }));
      try {
        await messagesApi.unpin(conversationId, messageId);
      } catch (err) {
        set((s) => ({ pinned: { ...s.pinned, [conversationId]: prev } }));
        throw err;
      }
    },

    toggleSaveMessage: async (message) => {
      const nextSaved = !message.is_saved;
      set((s) => ({
        messages: patchMessage(s.messages, message.conversation_id, message.id, { is_saved: nextSaved }),
      }));
      try {
        if (nextSaved) await messagesApi.save(message.id);
        else await messagesApi.unsave(message.id);
        return nextSaved;
      } catch (err) {
        set((s) => ({
          messages: patchMessage(s.messages, message.conversation_id, message.id, { is_saved: !nextSaved }),
        }));
        throw err;
      }
    },

    sendCode: async (conversationId, code, language, replyTo) => {
      const { data } = await messagesApi.send({
        conversation_id: conversationId,
        type: "code",
        body: code.trimEnd(),
        reply_to_id: replyTo?.id ?? null,
        metadata: { language: language || "plaintext" },
      });
      set((s) => ({
        messages: {
          ...s.messages,
          [conversationId]: upsert(s.messages[conversationId], { ...(data as ChatMessage), _animateIn: true }),
        },
      }));
      bumpConversation(data, 0);
    },

    sendContact: async (conversationId, user, replyTo) => {
      const { data } = await messagesApi.send({
        conversation_id: conversationId,
        type: "contact",
        body: user.display_name || user.username,
        reply_to_id: replyTo?.id ?? null,
        metadata: { user_id: user.id },
      });
      set((s) => ({
        messages: {
          ...s.messages,
          [conversationId]: upsert(s.messages[conversationId], { ...(data as ChatMessage), _animateIn: true }),
        },
      }));
      bumpConversation(data, 0);
    },

    sendSticker: async (conversationId, sticker, replyTo) => {
      const { data } = await messagesApi.send({
        conversation_id: conversationId,
        type: "sticker",
        reply_to_id: replyTo?.id ?? null,
        metadata: {
          sticker: {
            source: "custom",
            kind: "sticker",
            object_id: sticker.object_id,
            width: sticker.width,
            height: sticker.height,
          },
        },
      });
      void stickersApi.markUsed(sticker.id).catch(() => {});
      set((s) => ({
        messages: {
          ...s.messages,
          [conversationId]: upsert(s.messages[conversationId], { ...(data as ChatMessage), _animateIn: true }),
        },
      }));
      bumpConversation(data, 0);
    },

    sendGif: async (conversationId, gif, replyTo) => {
      const { data } = await messagesApi.send({
        conversation_id: conversationId,
        type: "sticker",
        reply_to_id: replyTo?.id ?? null,
        metadata: {
          sticker: {
            source: "giphy",
            kind: "gif",
            url: gif.url,
            width: gif.width,
            height: gif.height,
            alt: gif.title || null,
          },
        },
      });
      set((s) => ({
        messages: {
          ...s.messages,
          [conversationId]: upsert(s.messages[conversationId], { ...(data as ChatMessage), _animateIn: true }),
        },
      }));
      bumpConversation(data, 0);
    },

    forwardMessage: async (message, conversationIds) => {
      await messagesApi.forward(message.id, conversationIds);
      // Los mensajes reenviados llegan por socket (message:new) a cada chat.
    },

    emitTyping: (conversationId, isTyping) => {
      getSocket()?.emit(isTyping ? "typing:start" : "typing:stop", { conversationId });
    },

    createConversation: async (data) => {
      const { data: conv } = await conversationsApi.create(data);
      // Para entrar a la sala del socket (los mensajes nuevos llegan por `conv:<id>`).
      getSocket()?.emit("join:conversation", conv.id);
      if (!get().conversations.some((c) => c.id === conv.id)) {
        // La respuesta de create no trae los datos del otro usuario: se recarga la lista.
        await get().loadConversations().catch(() => {});
      }
      return conv.id;
    },

    updateMemberPrefs: async (conversationId, patch) => {
      const { userId, conversations } = get();
      const before = conversations.find((c) => c.id === conversationId);
      if (!userId || !before) return;
      const apply = (p: Partial<ConversationResponse>) =>
        set((s) => ({
          conversations: sortConversations(s.conversations.map((c) => (c.id === conversationId ? { ...c, ...p } : c))),
        }));
      apply(patch);
      try {
        await conversationsApi.updateMember(conversationId, userId, patch);
      } catch (err) {
        apply({ is_muted: before.is_muted, is_pinned: before.is_pinned });
        throw err;
      }
    },

    leaveConversation: async (conversationId) => {
      const { userId } = get();
      if (!userId) return;
      await conversationsApi.removeMember(conversationId, userId);
      set((s) => ({ conversations: s.conversations.filter((c) => c.id !== conversationId) }));
    },

    setDraft: (conversationId, text) => {
      set((s) => {
        const drafts = { ...s.drafts };
        if (text) drafts[conversationId] = text;
        else delete drafts[conversationId];
        return { drafts };
      });
      if (draftTimer) clearTimeout(draftTimer);
      draftTimer = setTimeout(() => {
        void AsyncStorage.setItem(DRAFTS_KEY, JSON.stringify(get().drafts));
      }, 500);
    },

    attach: (userId) => {
      set({ userId });
      void AsyncStorage.getItem(DRAFTS_KEY).then((raw) => {
        if (!raw) return;
        try {
          set({ drafts: JSON.parse(raw) as Record<string, string> });
        } catch {
          // Borradores corruptos: se ignoran.
        }
      });

      const socket = getSocket();
      if (!socket) return () => {};

      const onNew = (message: ChatMessage) => {
        if (message.thread_id) return;
        const { activeConversationId, conversations } = get();
        const isActive = message.conversation_id === activeConversationId && AppState.currentState === "active";
        const isOwn = message.sender_id === userId;

        set((s) => {
          const list = s.messages[message.conversation_id];
          if (!list) return {};
          // Si es un mensaje propio recién enviado que todavía espera respuesta HTTP,
          // reconciliarlo en su lugar conservando `_stableKey` (sin duplicar ni parpadear).
          if (isOwn && !list.some((m) => m.id === message.id)) {
            const pendingIdx = list.findIndex(
              (m) =>
                m._localId &&
                m._status === "sending" &&
                m.type === message.type &&
                (m.type === "media" || (m.body ?? "") === (message.body ?? "")),
            );
            if (pendingIdx !== -1) {
              const stableKey = list[pendingIdx]._stableKey ?? list[pendingIdx]._localId;
              return {
                messages: {
                  ...s.messages,
                  [message.conversation_id]: list.map((m, idx) =>
                    idx === pendingIdx ? { ...message, _stableKey: stableKey } : m,
                  ),
                },
              };
            }
          }
          return {
            messages: {
              ...s.messages,
              [message.conversation_id]: upsert(list, { ...message, _animateIn: true }),
            },
          };
        });
        bumpConversation(message, isActive || isOwn ? 0 : 1);

        if (!isOwn) {
          if (isActive) markRead(message.conversation_id, [message]);
          else socket.emit("messages:delivered", { conversationId: message.conversation_id, messageIds: [message.id] });
        }
        if (!conversations.some((c) => c.id === message.conversation_id)) void get().loadConversations();
      };

      const onPatch = (patch: { id: string; conversation_id?: string } & Partial<ChatMessage>) =>
        set((s) => ({ messages: patchMessage(s.messages, patch.conversation_id, patch.id, patch) }));

      // El servidor manda los totales; lo que votó este usuario se conserva del estado local
      // (igual que la web, applyPollUpdate con preserveVotes).
      const onPollUpdate = ({ messageId, poll }: { messageId: string; poll: PollResponse }) =>
        set((s) => {
          let current: PollResponse | null | undefined;
          for (const list of Object.values(s.messages)) {
            const found = list.find((m) => m.id === messageId);
            if (found) {
              current = found.poll;
              break;
            }
          }
          const merged: PollResponse = current
            ? {
                ...poll,
                has_voted: current.has_voted,
                options: poll.options.map((o) => ({
                  ...o,
                  voted: current?.options.find((c) => c.id === o.id)?.voted ?? false,
                })),
              }
            : poll;
          return { messages: patchMessage(s.messages, undefined, messageId, { poll: merged }) };
        });

      const onReaction = ({ messageId, reactions }: { messageId: string; reactions: MessageReaction[] }) =>
        set((s) => ({ messages: patchMessage(s.messages, undefined, messageId, { reactions }) }));

      const onThreadCount = ({ messageId, thread_count }: { messageId: string; thread_count: number }) =>
        set((s) => ({ messages: patchMessage(s.messages, undefined, messageId, { thread_count }) }));

      const onLinkPreview = ({
        messageId,
        conversationId,
        link_preview,
      }: {
        messageId: string;
        conversationId?: string;
        link_preview: LinkPreview;
      }) => set((s) => ({ messages: patchMessage(s.messages, conversationId, messageId, { link_preview }) }));

      const onReceipt = ({ messageId, delivered_count, read_count }: { messageId: string; delivered_count: number; read_count: number }) =>
        set((s) => ({ messages: patchMessage(s.messages, undefined, messageId, { delivered_count, read_count }) }));

      const onReadBatch = ({ countsMap }: { countsMap?: Record<string, { delivered_count: number; read_count: number }> }) => {
        if (!countsMap) return;
        set((s) => {
          let messages = s.messages;
          for (const [id, counts] of Object.entries(countsMap)) messages = patchMessage(messages, undefined, id, counts);
          return { messages };
        });
      };

      const onTypingStart = ({ conversationId, userId: who, displayName }: { conversationId: string; userId: string; displayName: string }) => {
        if (who === userId) return;
        set((s) => ({ typing: { ...s.typing, [conversationId]: { ...s.typing[conversationId], [who]: displayName } } }));
      };

      const onTypingStop = ({ conversationId, userId: who }: { conversationId: string; userId: string }) =>
        set((s) => {
          const conv = { ...s.typing[conversationId] };
          delete conv[who];
          return { typing: { ...s.typing, [conversationId]: conv } };
        });

      const onPresence = (event: {
        userId: string;
        presence: string;
        preferred_presence?: string;
        presence_message?: string | null;
        away_until?: string | null;
        auto_reply_enabled?: boolean;
      }) => {
        const hasMessage = "presence_message" in event;
        set((s) => {
          const nextMembers: Record<string, MemberResponse[]> = {};
          let membersChanged = false;
          for (const [convId, list] of Object.entries(s.members)) {
            if (list.some((m) => m.user_id === event.userId)) {
              membersChanged = true;
              nextMembers[convId] = list.map((m) =>
                m.user_id === event.userId ? { ...m, presence: event.presence } : m,
              );
            } else {
              nextMembers[convId] = list;
            }
          }
          return {
            onlineUsers: { ...s.onlineUsers, [event.userId]: event.presence },
            conversations: s.conversations.map((c) =>
              c.other_user_id === event.userId
                ? {
                    ...c,
                    member_presence: event.presence,
                    member_presence_message: hasMessage ? (event.presence_message ?? null) : c.member_presence_message,
                  }
                : c,
            ),
            ...(membersChanged ? { members: nextMembers } : {}),
          };
        });
        if (event.userId === userId) {
          const patch: Record<string, unknown> = { presence: event.presence };
          if ("preferred_presence" in event && event.preferred_presence) {
            patch.preferred_presence = event.preferred_presence;
          }
          if (hasMessage) patch.presence_message = event.presence_message ?? null;
          if ("away_until" in event) patch.away_until = event.away_until ?? null;
          if ("auto_reply_enabled" in event && typeof event.auto_reply_enabled === "boolean") {
            patch.auto_reply_enabled = event.auto_reply_enabled;
          }
          useAuthStore.getState().updateUser(patch);
        }
      };

      const onConversationUpdated = (patch: { id?: string } & Partial<ConversationResponse>) => {
        if (!patch.id) return;
        set((s) => ({ conversations: s.conversations.map((c) => (c.id === patch.id ? { ...c, ...patch } : c)) }));
      };

      const onReconnect = () => {
        void get().loadConversations();
        const active = get().activeConversationId;
        if (active) void get().openConversation(active);
      };

      // Presencia: el servidor marca "ausente" sin actividad; con la app al frente se avisa cada minuto.
      const ping = () => {
        if (AppState.currentState === "active" && socket.connected) socket.emit("presence:active");
      };
      const onConnect = () => {
        // Al reconectar desde segundo plano con la app visible, avisar actividad.
        ping();
      };
      const pingTimer = setInterval(ping, ACTIVITY_PING_MS);
      const appStateSub = AppState.addEventListener("change", (state) => {
        if (state !== "active") return;
        ping();
        onReconnect();
      });

      socket.on("connect", onConnect);
      socket.on("message:new", onNew);
      socket.on("message:edited", onPatch);
      socket.on("message:deleted", onPatch);
      socket.on("message:reaction", onReaction);
      socket.on("message:thread_count", onThreadCount);
      socket.on("message:link_preview", onLinkPreview);
      socket.on("poll:update", onPollUpdate);
      socket.on("message:receipt", onReceipt);
      socket.on("messages:read", onReadBatch);
      socket.on("typing:start", onTypingStart);
      socket.on("typing:stop", onTypingStop);
      socket.on("presence:changed", onPresence);
      socket.on("conversation:updated", onConversationUpdated);
      socket.io.on("reconnect", onReconnect);

      return () => {
        clearInterval(pingTimer);
        appStateSub.remove();
        socket.off("connect", onConnect);
        socket.off("message:new", onNew);
        socket.off("message:edited", onPatch);
        socket.off("message:deleted", onPatch);
        socket.off("message:reaction", onReaction);
        socket.off("message:thread_count", onThreadCount);
        socket.off("message:link_preview", onLinkPreview);
        socket.off("poll:update", onPollUpdate);
        socket.off("message:receipt", onReceipt);
        socket.off("messages:read", onReadBatch);
        socket.off("typing:start", onTypingStart);
        socket.off("typing:stop", onTypingStop);
        socket.off("presence:changed", onPresence);
        socket.off("conversation:updated", onConversationUpdated);
        socket.io.off("reconnect", onReconnect);
      };
    },

    reset: () =>
      set({
        userId: null,
        conversations: [],
        messages: {},
        hasMore: {},
        loadingOlder: {},
        typing: {},
        onlineUsers: {},
        pinned: {},
        members: {},
        drafts: {},
        activeConversationId: null,
      }),
  };
});
