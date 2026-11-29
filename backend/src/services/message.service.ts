import logger from '../config/logger';
import { toConversation } from '../config/eventBus';
import broadcastService from './broadcast.service';
import {
  messageRepository,
  conversationRepository,
  userRepository,
  auditRepository,
  savedMessageRepository,
  draftRepository,
  pollRepository,
  gameRepository,
  systemSettingsRepository,
} from '../repositories';
import notificationService from './notification.service';
import pushService from './push.service';
import storageService from './storage.service';
import linkPreviewService, { firstUrl } from './linkPreview.service';
import { NotFoundError, ForbiddenError, BadRequestError } from '../errors';
import { toMessageResponse, toSavedMessageResponse, toDraftResponse, toPollResponse, toGameResponse } from '../models';
import { resolveBodyFormat } from '../utils/markdown.util';
import { resolverMenciones, destinatariosDeMenciones, type Mencion } from '../utils/mentions.util';
import { urlesDeAvatares } from '../utils/avatarUrl.util';
import { storage } from '../config/storage';
import type { MessageResponse } from '../models/message.model';
import type { GameRow } from '../models/game.model';
import type { ReceiptDetail } from '../repositories/message.repository';
import type {
  SendMessageRequest,
  PaginationRequest,
  DraftRequest,
} from '../dtos/message.dto';

const AVATAR_BUCKET = 'messaging-avatars';
/** Una auto-respuesta de ausencia por interlocutor cada tantas horas, no por mensaje. */
const AUTO_REPLY_THROTTLE_HOURS = 4;
const DEFAULT_EDIT_WINDOW_MINUTES = 15;
const DEFAULT_DELETE_WINDOW_MINUTES = 15;

/** Lee una ventana de tiempo de system_settings, cayendo al default si no es válida. */
async function getWindowMinutes(key: string, defaultMinutes: number): Promise<number> {
  try {
    const row = await systemSettingsRepository.findByKey(key);
    const raw = row?.value;
    const minutes = parseInt(String(raw ?? ''), 10);
    if (!Number.isFinite(minutes) || minutes < 0) return defaultMinutes;
    return minutes;
  } catch {
    return defaultMinutes;
  }
}

/**
 * Texto que puede ir en la vista previa de un aviso fuera de la app. Sólo los
 * tipos que son texto; para el resto (adjuntos, encuestas, juegos…) el aviso
 * dice "Nuevo mensaje".
 */
function textoParaAviso(mensaje: MessageResponse): string | null {
  if (mensaje.type !== 'text' && mensaje.type !== 'code') return null;
  return typeof mensaje.body === 'string' && mensaje.body.trim() ? mensaje.body : null;
}

function assertWithinWindow(sentAt: Date | string | null, minutes: number, action: string): void {
  // 0 = unlimited (same convention as message_retention_days).
  if (minutes === 0) return;
  const sentMs = new Date(sentAt as Date).getTime();
  if (!Number.isFinite(sentMs)) {
    throw new BadRequestError(`Cannot ${action} this message`);
  }
  const elapsedMs = Date.now() - sentMs;
  if (elapsedMs > minutes * 60 * 1000) {
    throw new ForbiddenError(
      `Can only ${action} messages within ${minutes} minutes of sending`,
    );
  }
}

async function withAvatarUrl<T extends { avatar_object_key?: string | null; avatar_bucket?: string | null }>(user: T) {
  if (!user?.avatar_object_key) return user;
  try {
    const url = await storage.getSignedUrl(
      user.avatar_bucket || AVATAR_BUCKET,
      user.avatar_object_key,
      60 * 60,
    );
    return { ...user, avatar_url: url };
  } catch {
    return user;
  }
}

class MessageService {
  async send(userId: string, data: SendMessageRequest): Promise<MessageResponse> {
    // Verify membership
    const member = await conversationRepository.getMember(data.conversation_id, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');

    // Grupo/canal restringido por un admin a "sólo admins escriben".
    const conversation = await conversationRepository.findById(data.conversation_id);
    if (conversation?.is_read_only && !['owner', 'admin'].includes(member.role as string)) {
      throw new ForbiddenError('Only admins can send messages in this conversation');
    }

    // Thread replies must point at a root message of the same conversation.
    // Replying to a reply gets flattened onto the original root (Slack-style).
    if (data.thread_id) {
      const root = await messageRepository.findById(data.thread_id);
      if (!root || root.conversation_id !== data.conversation_id) {
        throw new BadRequestError('Invalid thread root');
      }
      if (root.thread_id) data.thread_id = root.thread_id;
    }

    if (data.type === 'contact') {
      const contactId = (data.metadata as { user_id?: string } | undefined)?.user_id;
      const contact = contactId ? await userRepository.findById(contactId) : null;
      if (!contact || contact.status === 'deleted') throw new BadRequestError('Contact not found');
      // El cuerpo es el nombre: lo muestran la lista de chats y la búsqueda.
      data.body = contact.display_name || contact.username;
      data.body_format = 'plain';
    }
    if (data.type === 'location') {
      const { lat, lng, label } = data.metadata as { lat: number; lng: number; label?: string | null };
      data.body = label || `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      data.body_format = 'plain';
    }

    if (data.type === 'code') {
      data.body_format = 'plain';
      const lang = (data.metadata as any)?.language || 'plaintext';
      data.metadata = { ...data.metadata, language: lang };
    }

    // ── @Menciones ────────────────────────────────────────────────────────
    // Se resuelven contra los miembros reales; lo que venga del cliente en
    // metadata.mentions se descarta (podría inventar destinatarios). Sólo
    // consultamos los miembros si hay una arroba: en un canal de 500 personas
    // no queremos una query extra en cada mensaje.
    const menciones = await this._resolverMenciones(data.conversation_id, data.type, data.body);
    const { mentions: _delCliente, ...metadataLimpia } = (data.metadata ?? {}) as Record<string, unknown>;
    data.metadata = menciones.length ? { ...metadataLimpia, mentions: menciones } : metadataLimpia;

    const message = await messageRepository.create({
      ...data,
      sender_id: userId,
      body_format: data.type === 'code' ? 'plain' : resolveBodyFormat(data.body, data.body_format),
    });

    // Add attachments if any
    if (data.attachment_ids && data.attachment_ids.length > 0) {
      for (let i = 0; i < data.attachment_ids.length; i++) {
        await messageRepository.addAttachment(message.id, data.attachment_ids[i], i);
      }
    }

    const full = await messageRepository.findWithAttachments(message.id);
    logger.info({ messageId: message.id, conversationId: data.conversation_id }, 'Message sent');

    const response = toMessageResponse(full)!;
    await this._adjuntarAvatares([response]);
    try {
      toConversation(data.conversation_id, 'message:new', response);
      // Let open timelines refresh the root's reply counter without refetching
      if (response.thread_id) {
        const threadCount = await messageRepository.countThreadReplies(response.thread_id);
        toConversation(data.conversation_id, 'message:thread_count', {
          messageId: response.thread_id,
          thread_count: threadCount,
        });
      }
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Failed to emit message:new');
    }

    // En segundo plano: que una notificación fallida no tumbe el envío.
    if (menciones.length > 0) {
      void this._notificarMenciones(response, menciones, userId);
    }
    if (response.thread_id) {
      void this._notificarHilo(response, menciones, userId);
    } else if (response.type !== 'system') {
      void this._pushNuevoMensaje(response, menciones, userId);
    }
    void this._autoResponderAusencia(response, userId);
    void linkPreviewService.attach(response);
    return response;
  }

  /**
   * Si el otro lado de un chat directo está ausente con auto-respuesta activa,
   * contesta con su mensaje de ausencia. Sólo en directos: en un grupo sería una
   * respuesta por cada ausente en cada mensaje.
   */
  async _autoResponderAusencia(mensaje: MessageResponse, autorId: string): Promise<void> {
    try {
      // Nunca respondemos una auto-respuesta: dos personas ausentes se
      // contestarían entre sí indefinidamente.
      if ((mensaje.metadata as { auto_reply?: boolean } | null)?.auto_reply) return;

      const conversacion = await conversationRepository.findById(mensaje.conversation_id);
      if (conversacion?.type !== 'direct') return;

      const miembros = await conversationRepository.getMembers(mensaje.conversation_id);
      for (const miembro of miembros) {
        if (miembro.user_id === autorId) continue;
        const ausente = await userRepository.findById(miembro.user_id);
        if (!ausente?.auto_reply_enabled || !ausente.presence_message || ausente.presence !== 'away') continue;
        // Vencida pero todavía no barrida por el job.
        if (ausente.away_until && new Date(ausente.away_until).getTime() <= Date.now()) continue;
        if (!await userRepository.reservarAutoRespuesta(miembro.user_id, autorId, AUTO_REPLY_THROTTLE_HOURS)) continue;

        await this.send(miembro.user_id, {
          conversation_id: mensaje.conversation_id,
          type: 'text',
          body: ausente.presence_message,
          body_format: 'plain',
          metadata: { auto_reply: true },
        });
        logger.info({ awayUserId: miembro.user_id, peerId: autorId }, 'Auto-reply sent');
      }
    } catch (err) {
      logger.warn({ err: (err as Error).message, messageId: mensaje.id }, 'Failed to send away auto-reply');
    }
  }

  /** Miembros → menciones del body. Vacío si no hay arrobas o el tipo no aplica. */
  async _resolverMenciones(
    conversationId: string,
    type: string | null | undefined,
    body: string | null | undefined,
  ): Promise<Mencion[]> {
    // En un bloque de código las arrobas son código, no menciones.
    if (type === 'code') return [];
    if (typeof body !== 'string' || !body.includes('@')) return [];
    const miembros = await conversationRepository.getMembers(conversationId, { limit: 500 });
    return resolverMenciones(body, miembros);
  }

  /**
   * Notificación in-app a los mencionados, respetando sus preferencias.
   *
   * A propósito NO guardamos un extracto del mensaje: `notifications.body` se
   * almacena en texto plano y el contenido de los mensajes va cifrado en reposo
   * (ver `utils/crypto.util`), así que copiarlo acá anularía esa protección. El
   * cliente ya tiene el mensaje y navega por `reference_id`.
   */
  async _notificarMenciones(
    mensaje: MessageResponse,
    menciones: Mencion[],
    autorId: string,
  ): Promise<void> {
    const destinatarios = destinatariosDeMenciones(menciones, autorId);
    if (destinatarios.length === 0) return;

    const autor = mensaje.sender_display_name || mensaje.sender_username || 'Alguien';
    let nombreChat: string | null = null;
    try {
      const conversacion = await conversationRepository.findById(mensaje.conversation_id);
      nombreChat = conversacion?.name ?? null;
    } catch {
      // El nombre es decorativo: si falla, la notificación igual sale.
    }
    const dondeFue = nombreChat ? ` en ${nombreChat}` : '';

    for (const destinatario of destinatarios) {
      await notificationService.notify(destinatario, {
        event: 'message.mention',
        type: 'mention',
        title: `${autor} te mencionó${dondeFue}`,
        reference_type: 'message',
        reference_id: mensaje.id,
        reference_data: {
          conversation_id: mensaje.conversation_id,
          thread_id: mensaje.thread_id ?? null,
        },
        conversationId: mensaje.conversation_id,
        realtime: {
          message_id: mensaje.id,
          conversation_id: mensaje.conversation_id,
          thread_id: mensaje.thread_id ?? null,
          sender_display_name: autor,
        },
        push: {
          kind: 'mention',
          params: { name: autor, chat: nombreChat },
          preview: textoParaAviso(mensaje),
          url: `/chat/${mensaje.conversation_id}`,
          tag: `conv-${mensaje.conversation_id}`,
          markRead: { conversationId: mensaje.conversation_id, messageId: mensaje.id },
        },
      });
    }
  }

  /**
   * Push de un mensaje común a los miembros que no están mirando. No deja
   * notificación en la bandeja: en la app el aviso lo da el propio mensaje.
   * Sólo se resuelven preferencias de quien tiene algún dispositivo suscripto,
   * así un canal grande no dispara una consulta por miembro en cada mensaje.
   */
  async _pushNuevoMensaje(mensaje: MessageResponse, menciones: Mencion[], autorId: string): Promise<void> {
    try {
      const mencionados = new Set(destinatariosDeMenciones(menciones, autorId));
      const miembros = await conversationRepository.getActiveMemberIds(mensaje.conversation_id);
      const candidatos = miembros.filter((id) => id !== autorId && !mencionados.has(id));
      const suscriptos = await pushService.filterReachableUserIds(candidatos);
      if (suscriptos.length === 0) return;

      const conversacion = await conversationRepository.findById(mensaje.conversation_id);
      const esDirecto = conversacion?.type === 'direct';
      const autor = mensaje.sender_display_name || mensaje.sender_username || 'Alguien';
      for (const destinatario of suscriptos) {
        await notificationService.notify(destinatario, {
          event: esDirecto ? 'message.direct' : 'message.group',
          type: 'message',
          title: autor,
          conversationId: mensaje.conversation_id,
          persist: false,
          push: {
            kind: 'message',
            params: { name: autor, chat: esDirecto ? null : conversacion?.name ?? null },
            preview: textoParaAviso(mensaje),
            url: `/chat/${mensaje.conversation_id}`,
            tag: `conv-${mensaje.conversation_id}`,
            markRead: { conversationId: mensaje.conversation_id, messageId: mensaje.id },
          },
        });
      }
    } catch (err) {
      logger.warn({ err: (err as Error).message, messageId: mensaje.id }, 'Failed to push new message');
    }
  }

  /**
   * Respuesta en un hilo: avisa al autor de la raíz y a quienes ya respondieron.
   * Los mencionados en esta misma respuesta quedan afuera: ya recibieron la mención.
   */
  async _notificarHilo(mensaje: MessageResponse, menciones: Mencion[], autorId: string): Promise<void> {
    if (!mensaje.thread_id) return;
    try {
      const mencionados = new Set(destinatariosDeMenciones(menciones, autorId));
      const participantes = await messageRepository.getThreadParticipantIds(mensaje.thread_id);
      const autor = mensaje.sender_display_name || mensaje.sender_username || 'Alguien';
      for (const destinatario of participantes) {
        if (destinatario === autorId || mencionados.has(destinatario)) continue;
        await notificationService.notify(destinatario, {
          event: 'thread.reply',
          type: 'thread',
          title: `${autor} respondió en un hilo`,
          reference_type: 'message',
          reference_id: mensaje.id,
          reference_data: { conversation_id: mensaje.conversation_id, thread_id: mensaje.thread_id },
          conversationId: mensaje.conversation_id,
          realtime: {
            message_id: mensaje.id,
            conversation_id: mensaje.conversation_id,
            thread_id: mensaje.thread_id,
            sender_display_name: autor,
          },
          push: {
            kind: 'threadReply',
            params: { name: autor },
            preview: textoParaAviso(mensaje),
            url: `/chat/${mensaje.conversation_id}`,
            tag: `thread-${mensaje.thread_id}`,
          },
        });
      }
    } catch (err) {
      logger.warn({ err: (err as Error).message, messageId: mensaje.id }, 'Failed to notify thread reply');
    }
  }

  // Root message + ordered replies for the thread side panel
  async getThread(messageId: string, userId: string) {
    const root = await messageRepository.findWithAttachments(messageId, userId);
    if (!root) throw new NotFoundError('Message');
    const member = await conversationRepository.getMember(root.conversation_id, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');

    const replies = await messageRepository.findThreadReplies(messageId, { viewerUserId: userId });
    const rootResponse = toMessageResponse(root)!;
    const replyResponses = replies.map((r) => toMessageResponse(r)!);
    await this._attachPolls([rootResponse, ...replyResponses], userId);
    await this._attachGames([rootResponse, ...replyResponses], userId);
    await this._adjuntarAvatares([rootResponse, ...replyResponses]);
    return { root: rootResponse, replies: replyResponses };
  }

  async getMessages(conversationId: string, userId: string, pagination?: PaginationRequest) {
    const member = await conversationRepository.getMember(conversationId, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');

    const messages = await messageRepository.findByConversation(conversationId, {
      ...pagination,
      viewerUserId: userId,
    });
    const responses = messages.map((m) => toMessageResponse(m)!);
    await this._attachPolls(responses, userId);
    await this._attachGames(responses, userId);
    await this._adjuntarAvatares(responses);
    return responses;
  }

  /**
   * Resuelve la foto del remitente de cada mensaje. Sin esto el cliente sólo
   * recibe `sender_avatar_key` (una clave de MinIO, no una URL) y todas las
   * burbujas ajenas caen a las iniciales.
   */
  async _adjuntarAvatares(responses: MessageResponse[]) {
    const urls = await urlesDeAvatares(responses.map((m) => m.sender_avatar_key));
    if (urls.size === 0) return;
    for (const m of responses) {
      if (m.sender_avatar_key) m.sender_avatar_url = urls.get(m.sender_avatar_key) ?? null;
    }
  }

  // Attach poll data (options + the user's votes) to any 'poll' type messages.
  async _attachPolls(responses: MessageResponse[], userId: string) {
    for (const m of responses) {
      if (m.type !== 'poll') continue;
      const poll = await pollRepository.findByMessageId(m.id);
      if (!poll) continue;
      const options = await pollRepository.getOptions(poll.id);
      const myVotes = await pollRepository.getUserVotes(poll.id, userId);
      m.poll = toPollResponse(poll, options, myVotes);
    }
    return responses;
  }

  // Attach game state (board/choices/masked word, redacted per viewer) to
  // any 'game' type messages.
  async _attachGames(responses: MessageResponse[], userId: string) {
    for (const m of responses) {
      if (m.type !== 'game') continue;
      const game = (await gameRepository.findByMessageId(m.id)) as GameRow | null;
      if (!game) continue;
      m.game = toGameResponse(game, userId);
    }
    return responses;
  }

  async getById(messageId: string) {
    const message = await messageRepository.findWithAttachments(messageId);
    if (!message) throw new NotFoundError('Message');
    return toMessageResponse(message);
  }

  async update(messageId: string, userId: string, body: string, bodyFormat?: string) {
    const message = await messageRepository.findById(messageId);
    if (!message) throw new NotFoundError('Message');
    if (message.is_deleted) throw new BadRequestError('Cannot edit a deleted message');
    if (message.sender_id !== userId) throw new ForbiddenError('Can only edit your own messages');

    const editWindow = await getWindowMinutes('message_edit_window_minutes', DEFAULT_EDIT_WINDOW_MINUTES);
    assertWithinWindow(message.sent_at, editWindow, 'edit');

    const format = resolveBodyFormat(body, bodyFormat);

    // Al editar hay que recalcular las menciones o el resaltado queda apuntando
    // al texto viejo. Los que ya estaban mencionados no se vuelven a notificar;
    // los que se agregan en la edición sí (caso "me olvidé de arrobarte").
    const menciones = await this._resolverMenciones(message.conversation_id, message.type, body);
    const yaMencionados = new Set(
      ((message.metadata as { mentions?: Mencion[] } | null)?.mentions ?? []).map((m) => m.user_id),
    );
    const { mentions: _previas, ...metadataLimpia } =
      (message.metadata ?? {}) as Record<string, unknown>;
    const metadata = menciones.length ? { ...metadataLimpia, mentions: menciones } : metadataLimpia;

    // Si cambió el link, la vista previa vieja ya no corresponde: se recalcula.
    const linkChanged = firstUrl(message.body) !== firstUrl(body);
    if (linkChanged) await messageRepository.setLinkPreview(messageId, null);

    const updated = await messageRepository.updateBody(messageId, body, userId, format, metadata);
    logger.info({ messageId }, 'Message edited');

    const response = toMessageResponse(updated);
    if (linkChanged && response) void linkPreviewService.attach(response);
    try {
      toConversation(message.conversation_id, 'message:edited', response);
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Failed to emit message:edited');
    }

    const nuevas = menciones.filter((m) => !yaMencionados.has(m.user_id));
    if (nuevas.length > 0 && response) {
      void this._notificarMenciones(response, nuevas, userId);
    }
    return response;
  }

  /**
   * Retención (`message_retention_days`): borra físicamente los mensajes más
   * viejos que el límite y los adjuntos que quedan sin uso. 0 = sin límite.
   * Va por tandas para no tomar locks largos; lo que no entra en esta corrida
   * sale en la siguiente.
   */
  async purgeExpired({ batchSize = 500, maxBatches = 20 } = {}): Promise<{ messages: number; objects: number }> {
    const days = await getWindowMinutes('message_retention_days', 0);
    if (days === 0) return { messages: 0, objects: 0 };

    let messages = 0;
    let objects = 0;
    for (let i = 0; i < maxBatches; i++) {
      const ids = await messageRepository.findExpiredIds(days, batchSize);
      if (ids.length === 0) break;
      const objectIds = await messageRepository.purge(ids);
      messages += ids.length;
      for (const objectId of objectIds) {
        try {
          if (await storageService.deleteIfUnreferenced(objectId)) objects++;
        } catch (err) {
          logger.warn({ err: (err as Error).message, objectId }, 'Failed to delete expired attachment');
        }
      }
      if (ids.length < batchSize) break;
    }

    if (messages > 0) {
      logger.info({ days, messages, objects }, 'Expired messages purged');
      auditRepository.log({
        action: 'message.retention_purge',
        resource_type: 'message',
        severity: 'info',
        category: 'messages',
        metadata: { retention_days: days, messages, objects },
      }).catch((err: Error) => logger.warn({ err: err.message }, 'Failed to write audit log'));
    }
    return { messages, objects };
  }

  async delete(messageId: string, userId: string) {
    const message = await messageRepository.findById(messageId);
    if (!message) throw new NotFoundError('Message');
    if (message.is_deleted) throw new BadRequestError('Message already deleted');

    // Owners delete their own messages; others need the global `messages.delete_any`
    // permission (moderators/admins). This connects per-message ownership with RBAC.
    const isOwner = message.sender_id === userId;
    const canDeleteAny = await userRepository.hasPermission(userId, 'messages.delete_any');
    if (!isOwner && !canDeleteAny) {
      throw new ForbiddenError('Can only delete your own messages');
    }

    // Own deletes respect the time window; moderators with delete_any can always
    // remove messages (including their own past the window).
    if (!canDeleteAny) {
      const deleteWindow = await getWindowMinutes(
        'message_delete_window_minutes',
        DEFAULT_DELETE_WINDOW_MINUTES,
      );
      assertWithinWindow(message.sent_at, deleteWindow, 'delete');
    }

    // Se sueltan los adjuntos y después se borra (bucket + fila) cada archivo que
    // quedó sin uso. Un reenvío comparte el objeto y un sticker puede seguir en la
    // colección de alguien: esos se conservan.
    const objectIds = await messageRepository.getAttachmentObjectIds(messageId);
    if (objectIds.length > 0) {
      await messageRepository.deleteAttachments(messageId);
      for (const objectId of objectIds) {
        try {
          await storageService.deleteIfUnreferenced(objectId);
        } catch (err) {
          logger.warn({ err: (err as Error).message, objectId }, 'Failed to delete attachment from storage');
        }
      }
    }

    const deleted = await messageRepository.softDelete(messageId, userId);
    logger.info({ messageId }, 'Message deleted');

    auditRepository.log({
      actor_id: userId,
      action: 'message.delete',
      resource_type: 'message',
      resource_id: messageId,
      severity: isOwner ? 'info' : 'warning',
      category: 'content',
      data_before: { conversation_id: message.conversation_id, sender_id: message.sender_id },
      data_after: { by_owner: isOwner },
    }).catch((err: Error) => logger.warn({ err: err.message }, 'Failed to write audit log'));

    const response = toMessageResponse(deleted);
    try {
      toConversation(message.conversation_id, 'message:deleted', response);
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Failed to emit message:deleted');
    }
    return response;
  }

  async addReaction(messageId: string, userId: string, emoji: string) {
    const result = await messageRepository.toggleReaction(messageId, userId, emoji);
    const reactions = await messageRepository.getReactions(messageId);
    try {
      const message = await messageRepository.findById(messageId);
      if (message) {
        toConversation(message.conversation_id, 'message:reaction', { messageId, reactions });
        // Sólo una reacción nueva avisa: cambiarla o quitarla no.
        if (result === 'added' && message.sender_id && message.sender_id !== userId) {
          void this._notificarReaccion(message.sender_id, message.conversation_id, messageId, userId, emoji);
        }
      }
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Failed to emit message:reaction');
    }
    return reactions;
  }

  async _notificarReaccion(
    autorId: string,
    conversationId: string,
    messageId: string,
    reactorId: string,
    emoji: string,
  ): Promise<void> {
    const reactor = await userRepository.findById(reactorId).catch(() => null);
    const nombre = reactor?.display_name || reactor?.username || 'Alguien';
    await notificationService.notify(autorId, {
      event: 'message.reaction',
      type: 'reaction',
      title: `${nombre} reaccionó ${emoji} a tu mensaje`,
      reference_type: 'message',
      reference_id: messageId,
      reference_data: { conversation_id: conversationId },
      conversationId,
      realtime: { message_id: messageId, conversation_id: conversationId, sender_display_name: nombre, emoji },
      push: {
        kind: 'reaction',
        params: { name: nombre, emoji },
        url: `/chat/${conversationId}`,
        tag: `reaction-${messageId}`,
      },
    });
  }

  async removeReaction(messageId: string, userId: string, emoji: string) {
    await messageRepository.removeReaction(messageId, userId, emoji);
    const reactions = await messageRepository.getReactions(messageId);
    try {
      const message = await messageRepository.findById(messageId);
      if (message) {
        toConversation(message.conversation_id, 'message:reaction', { messageId, reactions });
      }
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Failed to emit message:reaction');
    }
    return reactions;
  }

  async addReceipt(messageId: string, userId: string, type: string) {
    const receipt = await messageRepository.addReceipt(messageId, userId, type);
    try {
      const message = await messageRepository.findById(messageId);
      const counts = await messageRepository.getReceiptCounts(messageId);
      if (message) {
        toConversation(message.conversation_id, 'message:receipt', {
          messageId,
          conversationId: message.conversation_id,
          delivered_count: parseInt(String(counts.delivered_count), 10) || 0,
          read_count: parseInt(String(counts.read_count), 10) || 0,
        });
      }

      await broadcastService.syncFromMessageReceipt(messageId, userId, type);
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Failed to emit message:receipt');
    }
    return receipt;
  }

  async search(conversationId: string, userId: string, term: string, limit?: number) {
    const member = await conversationRepository.getMember(conversationId, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');

    const messages = await messageRepository.search(conversationId, term, limit);
    return messages.map(toMessageResponse);
  }

  // "Información del mensaje": cuándo se envió y, por destinatario, cuándo se
  // entregó y se leyó. Accesible para cualquier miembro de la conversación.
  async getMessageInfo(messageId: string, userId: string) {
    const message = await messageRepository.findById(messageId);
    if (!message) throw new NotFoundError('Message');
    const member = await conversationRepository.getMember(message.conversation_id, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');

    const receipts = await messageRepository.getReceipts(messageId);
    return {
      id: message.id,
      sender_id: message.sender_id,
      sent_at: message.sent_at,
      is_edited: message.is_edited,
      edited_at: message.edited_at,
      receipts: await Promise.all(receipts.map(async (r: ReceiptDetail) => {
        const withUrl = await withAvatarUrl(r).catch(() => r);
        return {
          user_id: r.user_id,
          display_name: r.display_name,
          username: r.username,
          avatar_url: (withUrl as { avatar_url?: string }).avatar_url ?? null,
          delivered_at: r.delivered_at,
          read_at: r.read_at,
        };
      })),
    };
  }

  async pinMessage(conversationId: string, messageId: string, userId: string) {
    return messageRepository.pinMessage(conversationId, messageId, userId);
  }

  async unpinMessage(conversationId: string, messageId: string) {
    return messageRepository.unpinMessage(conversationId, messageId);
  }

  async getPinnedMessage(conversationId: string, userId: string) {
    const member = await conversationRepository.getMember(conversationId, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');

    const message = await messageRepository.getPinnedMessage(conversationId);
    return message ? toMessageResponse(message) : null;
  }

  // ── Panel de detalle de conversación: Multimedia / Archivos / Links ────────
  async getConversationMedia(conversationId: string, userId: string, { limit, offset }: { limit: number; offset: number }) {
    const member = await conversationRepository.getMember(conversationId, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');
    return messageRepository.getConversationAttachments(conversationId, 'media', limit, offset);
  }

  async getConversationFiles(conversationId: string, userId: string, { limit, offset }: { limit: number; offset: number }) {
    const member = await conversationRepository.getMember(conversationId, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');
    return messageRepository.getConversationAttachments(conversationId, 'files', limit, offset);
  }

  async getConversationLinks(conversationId: string, userId: string, { limit, offset }: { limit: number; offset: number }) {
    const member = await conversationRepository.getMember(conversationId, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');

    // El candidate set ya viene acotado por el índice ciego (ver el repo), pero
    // un mensaje puede aportar 0, 1 o varias URLs — la paginación real de
    // "links" pasa por extraer todas las URLs del candidate set (limitado a un
    // batch generoso, más reciente primero) y recién ahí paginar en memoria.
    const CANDIDATE_BATCH = 300;
    const candidates = await messageRepository.getConversationLinkCandidates(conversationId, CANDIDATE_BATCH);
    const urlPattern = /https?:\/\/[^\s<>"')\]]+/gi;
    const links: Array<{ message_id: string; sent_at: Date | string | null; sender_display_name: string | null; url: string }> = [];
    for (const row of candidates) {
      const matches = row.body?.match(urlPattern) ?? [];
      for (const url of matches.slice(0, 5)) {
        links.push({ message_id: row.message_id, sent_at: row.sent_at, sender_display_name: row.sender_display_name, url });
      }
    }
    return links.slice(offset, offset + limit);
  }

  // ── Saved messages ────────────────────────────────────────────────────────
  async saveMessage(userId: string, messageId: string, note?: string | null) {
    const message = await messageRepository.findById(messageId);
    if (!message) throw new NotFoundError('Message');
    const member = await conversationRepository.getMember(message.conversation_id, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');
    return savedMessageRepository.save(userId, messageId, note);
  }

  async unsaveMessage(userId: string, messageId: string): Promise<void> {
    await savedMessageRepository.unsave(userId, messageId);
  }

  async listSaved(userId: string, pagination?: { limit?: number; offset?: number }) {
    const rows = await savedMessageRepository.list(userId, pagination);
    const responses = rows.map((r) => toSavedMessageResponse(r)!);
    await this._adjuntarAvatares(responses);
    return responses;
  }

  // ── Drafts ──────────────────────────────────────────────────────────────
  async saveDraft(userId: string, conversationId: string, data: DraftRequest) {
    const member = await conversationRepository.getMember(conversationId, userId);
    if (!member) throw new ForbiddenError('Not a member of this conversation');
    const draft = await draftRepository.upsert(userId, conversationId, data);
    return toDraftResponse(draft);
  }

  async getDraft(userId: string, conversationId: string) {
    const draft = await draftRepository.get(userId, conversationId);
    return draft ? toDraftResponse(draft) : null;
  }

  async deleteDraft(userId: string, conversationId: string): Promise<void> {
    await draftRepository.remove(userId, conversationId);
  }

  async listDrafts(userId: string) {
    const drafts = await draftRepository.listByUser(userId);
    return drafts.map(toDraftResponse);
  }

  // ── Forwarding ────────────────────────────────────────────────────────────
  async forward(userId: string, messageId: string, conversationIds: string[]) {
    const source = await messageRepository.findById(messageId);
    if (!source) throw new NotFoundError('Message');
    const srcMember = await conversationRepository.getMember(source.conversation_id, userId);
    if (!srcMember) throw new ForbiddenError('Not a member of the source conversation');

    const objectIds = await messageRepository.getAttachmentObjectIds(messageId);
    const results: MessageResponse[] = [];

    for (const convId of conversationIds) {
      const member = await conversationRepository.getMember(convId, userId);
      if (!member) continue; // silently skip conversations the user isn't part of

      const targetConv = await conversationRepository.findById(convId);
      if (targetConv?.is_read_only && !['owner', 'admin'].includes(member.role as string)) continue;

      const created = await messageRepository.create({
        conversation_id: convId,
        sender_id: userId,
        type: objectIds.length ? 'media' : 'text',
        body: source.body,
        forwarded_from_id: source.id,
        forwarded_from_conv: source.conversation_id,
      });

      // Forwarded copies reference the same storage objects (no re-upload).
      for (let i = 0; i < objectIds.length; i++) {
        await messageRepository.addAttachment(created.id, objectIds[i], i);
      }

      const full = await messageRepository.findWithAttachments(created.id);
      const response = toMessageResponse(full)!;
      try {
        toConversation(convId, 'message:new', response);
      } catch (err) {
        logger.warn({ err: (err as Error).message }, 'Failed to emit message:new (forward)');
      }
      results.push(response);
    }

    logger.info({ messageId, targets: results.length }, 'Message forwarded');
    return results;
  }
}

export default new MessageService();
