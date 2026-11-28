import logger from '../config/logger';
import crypto from 'crypto';
import config from '../config';
import {
  callRepository,
  conversationRepository,
  messageRepository,
  relationshipRepository,
  userRepository,
} from '../repositories';
import { BadRequestError, ForbiddenError, NotFoundError } from '../errors';
import { toCallResponse, toMessageResponse, toCallHistoryItem } from '../models';
import { storage } from '../config/storage';
import { toCall, toConversation, toUser } from '../config/eventBus';
import notificationService from './notification.service';
import storageService from './storage.service';
import messageService from './message.service';
import sfuService, { roomName, RECORDINGS_BUCKET } from './sfu.service';
import { storageRepository } from '../repositories';
import type { CallRow } from '../models/call.model';
import type { CallHistoryItem } from '../models/call.model';
import type { InitiateCallRequest, UpdateParticipantRequest } from '../dtos/call.dto';
import type { Row } from '../types/rows';
import type { ParticipantWithUser } from '../repositories/call.repository';

const AVATAR_BUCKET = 'messaging-avatars';

async function signAvatar(key: string | null | undefined): Promise<string | null> {
  if (!key) return null;
  try {
    return await storage.getSignedUrl(AVATAR_BUCKET, key, 60 * 60 * 24);
  } catch {
    return null;
  }
}

// Firma la URL del avatar (directos) para que el frontend muestre la foto.
async function withAvatarUrl(item: CallHistoryItem | null) {
  if (!item?.avatar_key) return item;
  const url = await signAvatar(item.avatar_key);
  return url ? { ...item, avatar_url: url } : item;
}

const TERMINAL_STATUSES = ['ended', 'missed', 'rejected', 'failed'];

// Lo mismo que timbra el cliente (RING_TIMEOUT_MS en callStore) antes de colgar.
const RING_SECONDS = 35;

const PERMISSION_BY_TYPE: Record<string, string> = {
  voice: 'calls.make_voice',
  video: 'calls.make_video',
  screen_share: 'calls.make_video',
  conference: 'calls.make_conference',
};

// Los ids de llamada de la señalización vienen del cliente sin pasar por Joi:
// sin este filtro un id mal formado haría fallar la query de Postgres.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Ajustes de participante que sólo puede tocar quien inició la llamada.
const HOST_FIELDS = ['can_speak', 'can_video', 'can_share_screen', 'is_muted_by_host'] as const;

class CallService {
  async initiate(userId: string, data: InitiateCallRequest) {
    const permission = PERMISSION_BY_TYPE[data.type];
    if (!(await userRepository.hasPermission(userId, permission))) {
      throw new ForbiddenError(`Missing required permission: ${permission}`);
    }

    const requested = [...new Set(data.participant_ids)].filter((id) => id !== userId);
    if (requested.length === 0) throw new BadRequestError('A call needs at least one other participant');

    // En una conversación sólo se puede llamar a sus miembros, y sólo si uno lo es.
    if (data.conversation_id) {
      const [member] = await conversationRepository.filterActiveMemberIds(data.conversation_id, [userId]);
      if (!member) throw new ForbiddenError('Not a member of this conversation');
      const members = await conversationRepository.filterActiveMemberIds(data.conversation_id, requested);
      if (members.length !== requested.length) {
        throw new BadRequestError('All participants must be members of the conversation');
      }
    }

    // "Quién puede llamarme" de cada invitado. En un grupo se sigue con los que
    // aceptan; si no queda nadie (o es un directo), no se llama.
    const invitees: string[] = [];
    for (const id of requested) {
      if (await this.acceptsCallsFrom(id, userId)) invitees.push(id);
    }
    if (invitees.length === 0) throw new ForbiddenError('This user does not accept calls from you');

    const call: CallRow = await callRepository.create({
      conversation_id: data.conversation_id,
      type: data.type,
      initiated_by: userId,
    });

    // Add initiator as first participant
    await callRepository.addParticipant(call.id, userId);
    await callRepository.updateParticipant(call.id, userId, { status: 'joined' });

    // Invite other participants
    for (const pid of invitees) {
      await callRepository.addParticipant(call.id, pid);
    }

    // Grupales (más de dos personas) por el SFU si está configurado; 1:1 sigue P2P.
    let created: CallRow = call;
    if (invitees.length > 1 && sfuService.enabled) {
      created = await callRepository.setSfuRoom(call.id, config.livekit.url, roomName(call.id));
    }

    created.participants = await callRepository.getParticipants(call.id);
    logger.info({ callId: call.id, type: data.type, sfu: !!created.room_id }, 'Call initiated');
    return toCallResponse(created);
  }

  /**
   * Datos para entrar a la llamada: con SFU, la URL y un token de LiveKit; sin
   * SFU, `mesh` (el cliente arma la malla P2P como siempre). Trae también si se
   * está grabando, para mostrar el aviso a quien entra tarde.
   */
  async join(callId: string, user: Row<'users'>) {
    const call = await this._findAsParticipant(callId, user.id);
    if (TERMINAL_STATUSES.includes(call.status as string)) throw new BadRequestError('Call already ended');
    const recording = call.room_id ? await callRepository.findActiveRecording(callId) : null;
    // Entrar con la grabación en marcha, después de ver el aviso, cuenta como consentimiento.
    if (recording) await callRepository.addConsent(recording.id, user.id);
    const base = {
      recording: recording ? await this._recordingState(recording) : null,
      can_record: !!call.room_id && sfuService.recordingEnabled
        && await userRepository.hasPermission(user.id, 'calls.record'),
    };
    if (!call.room_id || !sfuService.enabled) return { mode: 'mesh' as const, ...base };
    const token = await sfuService.createToken(callId, { id: user.id, name: user.display_name || user.username });
    return { mode: 'sfu' as const, url: config.livekit.url, token, ...base };
  }

  /**
   * Arranca la grabación. Consentimiento por aviso: todos ven que se graba y el
   * que no quiere, sale. Quedan en `consented_by` los que estaban dentro.
   */
  async startRecording(callId: string, user: Row<'users'>) {
    const call = await this._findAsParticipant(callId, user.id);
    if (!call.room_id || !sfuService.recordingEnabled) throw new BadRequestError('Recording is not available for this call');
    if (call.status !== 'active') throw new BadRequestError('Call is not active');
    if (!(await userRepository.hasPermission(user.id, 'calls.record'))) {
      throw new ForbiddenError('Missing required permission: calls.record');
    }
    if (await callRepository.findActiveRecording(callId)) throw new BadRequestError('Already recording');

    const objectKey = storageService.generateObjectKey('recording', `llamada-${callId}.mp4`);
    const info = await sfuService.startRecording(callId, objectKey);
    const joined = (await callRepository.getParticipants(callId))
      .filter((p) => p.status === 'joined')
      .map((p) => p.user_id);
    const recording = await callRepository.createRecording({
      call_id: callId,
      started_by: user.id,
      egress_id: info.egressId,
      consented_by: [...new Set([user.id, ...joined])],
    });
    logger.info({ callId, egressId: info.egressId }, 'Call recording started');
    const state = await this._recordingState(recording);
    toCall(callId, 'call:recording', { callId, recording: state });
    return state;
  }

  /** Para la grabación en curso. El archivo llega después, por el webhook de Egress. */
  async stopRecording(callId: string, user: Row<'users'>) {
    await this._findAsParticipant(callId, user.id);
    const recording = await callRepository.findActiveRecording(callId);
    if (!recording) throw new NotFoundError('Recording');
    if (recording.started_by !== user.id && !(await userRepository.hasPermission(user.id, 'calls.record'))) {
      throw new ForbiddenError('Only who started the recording can stop it');
    }
    await callRepository.updateRecording(recording.id, { status: 'processing', ended: true });
    try {
      if (recording.egress_id) await sfuService.stopRecording(recording.egress_id);
    } catch (err) {
      // Si Egress ya había terminado (la sala se vació), el webhook llega igual.
      logger.warn({ err: (err as Error).message, callId }, 'Failed to stop egress');
    }
    toCall(callId, 'call:recording', { callId, recording: null });
    return { stopped: true };
  }

  /**
   * Webhook de LiveKit. Sólo interesa `egress_ended`: registra el MP4 como
   * storage object y lo deja en el chat de la llamada como mensaje con adjunto.
   */
  async handleSfuWebhook(body: string, authHeader: string | undefined) {
    const event = await sfuService.receiveWebhook(body, authHeader);
    if (event.event !== 'egress_ended' || !event.egressInfo) return { handled: false };
    const info = event.egressInfo;
    const recording = await callRepository.findRecordingByEgress(info.egressId);
    if (!recording) return { handled: false };
    if (recording.status === 'ready' || recording.status === 'failed') return { handled: true };

    const file = info.fileResults?.[0];
    const callId = recording.call_id;
    if (!file || !file.filename || info.error) {
      await callRepository.updateRecording(recording.id, { status: 'failed', error: info.error || 'No file', ended: true });
      // `failed`: que quien grababa se entere, si no el indicador sólo se apaga.
      toCall(callId, 'call:recording', { callId, recording: null, failed: true });
      logger.warn({ callId, egressId: info.egressId, error: info.error }, 'Call recording failed');
      return { handled: true };
    }

    const durationMs = Math.round(Number(file.duration) / 1e6);
    const object = await storageRepository.create({
      uploader_id: recording.started_by,
      bucket_name: RECORDINGS_BUCKET,
      object_key: file.filename,
      original_filename: `grabacion-${new Date().toISOString().slice(0, 10)}.mp4`,
      mime_type: 'video/mp4',
      file_size_bytes: Number(file.size),
      object_type: 'recording',
      duration_ms: durationMs || null,
      // Lo genera el propio servidor desde la sala: no lo subió un usuario.
      virus_scan_status: 'skipped',
      processing_status: 'ready',
    });
    await callRepository.updateRecording(recording.id, { status: 'ready', object_id: object.id, ended: true });
    toCall(callId, 'call:recording', { callId, recording: null });

    const call = await callRepository.findById(callId);
    if (call?.conversation_id && recording.started_by) {
      try {
        await messageService.send(recording.started_by, {
          conversation_id: call.conversation_id,
          type: 'media',
          attachment_ids: [object.id],
          metadata: { call_recording: { call_id: callId, recording_id: recording.id } },
        });
      } catch (err) {
        logger.warn({ err: (err as Error).message, callId }, 'Failed to post call recording message');
      }
    }
    logger.info({ callId, objectId: object.id, durationMs }, 'Call recording ready');
    return { handled: true };
  }

  async _recordingState(recording: { id: string; started_by: string | null; started_at: unknown }) {
    const starter = recording.started_by ? await userRepository.findById(recording.started_by) : null;
    return {
      id: recording.id,
      started_at: recording.started_at,
      started_by: starter ? { id: starter.id, display_name: starter.display_name || starter.username } : null,
    };
  }

  async getById(callId: string, userId: string) {
    const call = await this._findAsParticipant(callId, userId);
    call.participants = await callRepository.getParticipants(callId);
    return toCallResponse(call);
  }

  async updateStatus(callId: string, userId: string, status: string, endReason?: string | null) {
    const call = await this._findAsParticipant(callId, userId);

    const wasTerminal = TERMINAL_STATUSES.includes(call.status as string);
    const updated: CallRow = await callRepository.updateStatus(callId, status, endReason ?? null);
    updated.participants = await callRepository.getParticipants(callId);
    logger.info({ callId, status }, 'Call status updated');

    // Al finalizar por primera vez, dejamos un evento en el timeline de la
    // conversación. Sirve de aviso en el chat y de historial persistente.
    if (!wasTerminal && TERMINAL_STATUSES.includes(status) && updated.conversation_id) {
      await this._emitCallEvent(updated).catch((err: Error) =>
        logger.warn({ err: err.message, callId }, 'Failed to post call event message'),
      );
    }
    if (!wasTerminal && status === 'missed') {
      void this._notifyMissed(updated);
    }
    return toCallResponse(updated);
  }

  /** Llamada perdida: avisa a los invitados que nunca llegaron a entrar. */
  async _notifyMissed(call: CallRow) {
    const participants = (call.participants || []) as ParticipantWithUser[];
    const caller = participants.find((p) => p.user_id === call.initiated_by);
    const name = caller?.display_name || caller?.username || 'Alguien';
    const missed = participants
      .filter((p) => p.user_id !== call.initiated_by && p.status !== 'joined');
    for (const participant of missed) {
      await notificationService.notify(participant.user_id, {
        event: 'call.missed',
        type: 'call',
        title: call.type === 'video' ? `Videollamada perdida de ${name}` : `Llamada perdida de ${name}`,
        reference_type: 'call',
        reference_id: call.id,
        reference_data: { conversation_id: call.conversation_id, call_type: call.type },
        conversationId: call.conversation_id,
        realtime: { call_id: call.id, conversation_id: call.conversation_id, sender_display_name: name },
        // Mismo tag que el timbre: el aviso de "perdida" reemplaza al que sonaba.
        push: {
          kind: 'missedCall',
          params: { name },
          url: call.conversation_id ? `/chat/${call.conversation_id}` : '/calls',
          tag: `call-${call.id}`,
        },
      });
    }
  }

  // Inserta y difunde un mensaje de sistema que resume la llamada finalizada.
  async _emitCallEvent(call: CallRow) {
    // updateStatus sólo llama acá con llamadas que tienen conversación (una
    // llamada suelta no tiene timeline donde dejar el evento).
    if (!call.conversation_id) return;

    const outcome =
      call.status === 'ended' ? 'completed'
      : call.status === 'rejected' ? 'declined'
      : 'missed';

    const message = await messageRepository.create({
      conversation_id: call.conversation_id,
      sender_id: call.initiated_by,   // atribuido al que inició; se renderiza centrado
      type: 'system',
      body: null,
      metadata: {
        event: 'call',
        call_id: call.id,
        call_type: call.type,
        outcome,
        duration_seconds: call.duration_seconds || 0,
        initiated_by: call.initiated_by,
      },
    });

    const full = await messageRepository.findWithAttachments(message.id);
    const response = toMessageResponse(full);
    try {
      toConversation(call.conversation_id, 'message:new', response);
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Failed to emit call event message:new');
    }
    return response;
  }

  /**
   * Cada participante actualiza su propio estado; los permisos dentro de la
   * llamada (micrófono, cámara, pantalla) sólo los cambia quien la inició.
   */
  async updateParticipant(
    callId: string,
    actorId: string,
    userId: string,
    fields: UpdateParticipantRequest,
  ) {
    const call = await this._findAsParticipant(callId, actorId);
    const isHost = call.initiated_by === actorId;
    if (actorId !== userId && !isHost) {
      throw new ForbiddenError('Only the call host can update other participants');
    }
    if (!isHost && HOST_FIELDS.some((f) => fields[f] !== undefined)) {
      throw new ForbiddenError('Only the call host can change participant permissions');
    }

    const participant = await callRepository.updateParticipant(callId, userId, fields);
    if (!participant) throw new NotFoundError('Call participant');
    return participant;
  }

  async getByConversation(
    conversationId: string,
    userId: string,
    pagination?: { limit?: number; offset?: number },
  ) {
    const [member] = await conversationRepository.filterActiveMemberIds(conversationId, [userId]);
    if (!member) throw new ForbiddenError('Not a member of this conversation');
    const calls = await callRepository.findByConversation(conversationId, pagination);
    return calls.map(toCallResponse);
  }

  async getActiveByUser(userId: string) {
    const calls = await callRepository.findActiveByUser(userId);
    return calls.map(toCallResponse);
  }

  async getHistoryByUser(
    userId: string,
    pagination: { limit?: number; offset?: number } | undefined,
    filter?: string,
  ) {
    const rows = await callRepository.findByUser(userId, { ...pagination, filter });
    return Promise.all(rows.map((row) => withAvatarUrl(toCallHistoryItem(row))));
  }

  /**
   * Para la señalización por socket: si `userId` participa de la llamada,
   * devuelve la llamada y los ids del resto de participantes; si no, null.
   * Con `liveOnly` también descarta llamadas ya terminadas.
   */
  async getPeers(
    callId: unknown,
    userId: string,
    { liveOnly = false }: { liveOnly?: boolean } = {},
  ): Promise<{ call: CallRow; peerIds: string[] } | null> {
    if (typeof callId !== 'string' || !UUID_RE.test(callId)) return null;
    const call: CallRow | null = await callRepository.findById(callId);
    if (!call) return null;
    if (liveOnly && TERMINAL_STATUSES.includes(call.status as string)) return null;
    const ids = await callRepository.getParticipantIds(callId);
    if (!ids.includes(userId)) return null;
    return { call, peerIds: ids.filter((id) => id !== userId) };
  }

  /**
   * Push del timbre para los invitados que no tienen la app abierta. Sin
   * bandeja: si la atienden no queda nada que leer, y si no, llega la de
   * llamada perdida.
   */
  async pushRing(call: CallRow, callerName: string, calleeIds: string[]) {
    let chat: string | null = null;
    if (call.conversation_id) {
      const conversation = await conversationRepository.findById(call.conversation_id).catch(() => null);
      if (conversation?.type !== 'direct') chat = conversation?.name ?? null;
    }
    for (const calleeId of calleeIds) {
      await notificationService.notify(calleeId, {
        event: 'call.incoming',
        type: 'call',
        title: callerName,
        conversationId: call.conversation_id,
        persist: false,
        push: {
          kind: 'incomingCall',
          params: { name: callerName, chat, video: call.type === 'video' },
          url: call.conversation_id ? `/chat/${call.conversation_id}?call=${call.id}` : `/calls?call=${call.id}`,
          tag: `call-${call.id}`,
          call: { callId: call.id },
        },
      });
    }
  }

  /**
   * Timbres que siguen activos para `userId`. Al conectarse (por ejemplo, al
   * abrir la app desde la notificación push) se le vuelven a mandar: el
   * `call:incoming` original salió cuando no tenía la app abierta.
   */
  async pendingRingsFor(userId: string) {
    const calls = await callRepository.findRingingForUser(userId, RING_SECONDS);
    return Promise.all(calls.map(async (call) => {
      const [caller, ids] = await Promise.all([
        userRepository.findById(call.initiated_by),
        callRepository.getParticipantIds(call.id),
      ]);
      return {
        callId: call.id,
        conversationId: call.conversation_id,
        type: call.type,
        from: caller ? await this.describeCaller(caller) : { id: call.initiated_by, display_name: '', avatar_url: null },
        participantIds: ids,
        silent: (await this.ringModeFor(userId)) !== 'ring',
      };
    }));
  }

  /** El invitado rechaza: queda registrado y se avisa a la sala y a sus otras sesiones. */
  async decline(callId: string, userId: string, reason: 'declined' | 'busy') {
    await callRepository.updateParticipant(callId, userId, { status: reason === 'busy' ? 'busy' : 'rejected' });
    toCall(callId, 'call:rejected', { callId, userId, reason });
    // Que deje de sonar en las demás pestañas/dispositivos del mismo usuario.
    toUser(userId, 'call:cancelled', { callId });
  }

  /** ¿`calleeId` acepta llamadas de `callerId`? Bloqueos y su preferencia de privacidad. */
  async acceptsCallsFrom(calleeId: string, callerId: string): Promise<boolean> {
    if (await relationshipRepository.isBlocked(calleeId, callerId)) return false;
    const { call_privacy: privacy } = await notificationService.getSettings(calleeId);
    if (privacy === 'nobody') return false;
    if (privacy === 'contacts') return relationshipRepository.hasContact(calleeId, callerId);
    return true;
  }

  /**
   * Cómo le suena el timbre a `calleeId` ahora: normal, sin sonido (no molestar
   * con "sonar en silencio") o directamente rechazada como ocupado.
   */
  async ringModeFor(calleeId: string): Promise<'ring' | 'silent' | 'reject'> {
    if (!(await notificationService.isQuietNow(calleeId))) return 'ring';
    const { call_dnd_behavior: behavior } = await notificationService.getSettings(calleeId);
    return behavior === 'reject' ? 'reject' : 'silent';
  }

  /**
   * Servidores ICE para el navegador. Las credenciales TURN siguen el esquema
   * "REST API" de coturn (`use-auth-secret`): usuario = vencimiento + id, clave
   * = HMAC-SHA1 del usuario con el secreto compartido. Vencen solas, así que
   * filtrarlas no sirve por mucho tiempo.
   */
  getIceServers(userId: string) {
    const { stunUrls, turnUrls, turnSecret, turnTtlSeconds } = config.ice;
    const iceServers: { urls: string[]; username?: string; credential?: string }[] = [];
    if (stunUrls.length) iceServers.push({ urls: stunUrls });
    if (turnUrls.length && turnSecret) {
      const username = `${Math.floor(Date.now() / 1000) + turnTtlSeconds}:${userId}`;
      const credential = crypto.createHmac('sha1', turnSecret).update(username).digest('base64');
      iceServers.push({ urls: turnUrls, username, credential });
    }
    return { ice_servers: iceServers, ttl_seconds: turnTtlSeconds };
  }

  async recordQuality(
    callId: string,
    userId: string,
    stats: { rtt_ms?: number | null; jitter_ms?: number | null; packet_loss_pct?: number | null },
  ) {
    await this._findAsParticipant(callId, userId);
    await callRepository.recordQuality(callId, userId, {
      rttMs: stats.rtt_ms ?? null,
      jitterMs: stats.jitter_ms ?? null,
      packetLossPct: stats.packet_loss_pct ?? null,
    });
  }

  /** Quién llama, armado en el servidor: el cliente no puede hacerse pasar por otro. */
  async describeCaller(user: Row<'users'>) {
    return {
      id: user.id,
      display_name: user.display_name,
      avatar_url: await signAvatar(user.avatar_object_key),
    };
  }

  async _findAsParticipant(callId: string, userId: string): Promise<CallRow> {
    const call: CallRow | null = await callRepository.findById(callId);
    if (!call) throw new NotFoundError('Call');
    const ids = await callRepository.getParticipantIds(callId);
    if (!ids.includes(userId)) throw new ForbiddenError('Not a participant of this call');
    return call;
  }
}

export default new CallService();
