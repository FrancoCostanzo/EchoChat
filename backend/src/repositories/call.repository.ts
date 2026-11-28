import { sql } from 'kysely';
import BaseRepository from './base.repository';
import { upsert, insertIgnore } from '../config/db/upsert';
import { now, nowMinus, secondsSince, json } from '../config/db/sql';
import type { Row } from '../types/rows';
import type { CallHistoryRow } from '../models/call.model';
import type { UpdateParticipantRequest } from '../dtos/call.dto';

type CallRow = Row<'calls'>;
type ParticipantRow = Row<'call_participants'>;
export type RecordingRow = Row<'call_recordings'>;

/** Participante con los datos del usuario que trae el JOIN. */
export type ParticipantWithUser = ParticipantRow & {
  username: string;
  display_name: string;
  avatar_object_key: string | null;
};

class CallRepository extends BaseRepository<CallRow> {
  constructor() {
    super('calls');
  }

  async create(
    { conversation_id, type, initiated_by }: {
      conversation_id?: string | null;
      type: string;
      initiated_by: string;
    },
  ): Promise<CallRow> {
    const row = await this.db.insertInto('calls')
      .values({ conversation_id: conversation_id || null, type, initiated_by })
      .returningAll()
      .executeTakeFirstOrThrow();
    return row as CallRow;
  }

  async updateStatus(id: string, status: string, endReason: string | null = null): Promise<CallRow> {
    const ending = status === 'ended' || status === 'missed' || status === 'rejected' || status === 'failed';
    const row = await this.db.updateTable('calls')
      .set((eb) => {
        const changes: Record<string, unknown> = { status };
        if (status === 'active') changes.answered_at = now();
        if (ending) {
          changes.ended_at = now();
          changes.end_reason = endReason;
          // La primera vez que se cierra una llamada atendida, su duración (antes
          // lo hacía el trigger fn_calculate_call_duration).
          changes.duration_seconds = eb.case()
            .when(eb.and([eb('ended_at', 'is', null), eb('answered_at', 'is not', null)]))
            .then(secondsSince('answered_at'))
            .else(eb.ref('duration_seconds'))
            .end();
        }
        return changes;
      })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirst();
    return row as CallRow;
  }

  async addParticipant(callId: string, userId: string): Promise<ParticipantRow | undefined> {
    const row = await upsert(this.db, { table: 'call_participants', values: { call_id: callId, user_id: userId }, conflict: ['call_id', 'user_id'], returning: true });
    return row as ParticipantRow | undefined;
  }

  async updateParticipant(
    callId: string,
    userId: string,
    fields: UpdateParticipantRequest,
  ): Promise<ParticipantRow | null | undefined> {
    const allowed = ['status', 'can_speak', 'can_video', 'can_share_screen', 'is_muted_by_host'] as const;
    const changes: Record<string, unknown> = {};
    for (const key of allowed) {
      if (fields[key] !== undefined) changes[key] = fields[key];
    }
    // Update timestamp columns based on status
    if (fields.status === 'joined') changes.joined_at = now();
    if (['left', 'rejected', 'no_answer', 'busy'].includes(fields.status as string)) changes.left_at = now();

    if (Object.keys(changes).length === 0) return null;

    const row = await this.db.updateTable('call_participants')
      .set(changes)
      .where('call_id', '=', callId)
      .where('user_id', '=', userId)
      .returningAll()
      .executeTakeFirst();
    return row as ParticipantRow | undefined;
  }

  /**
   * Calidad medida por un participante al colgar. Queda en su fila y se
   * recalcula el resumen de la llamada (`calls.quality_stats`).
   */
  async recordQuality(
    callId: string,
    userId: string,
    { rttMs, jitterMs, packetLossPct }: { rttMs: number | null; jitterMs: number | null; packetLossPct: number | null },
  ): Promise<void> {
    await this.db.updateTable('call_participants')
      .set({ avg_latency_ms: rttMs === null ? null : Math.round(rttMs), avg_packet_loss: packetLossPct })
      .where('call_id', '=', callId)
      .where('user_id', '=', userId)
      .execute();
    // Resumen de la llamada: promedio de los participantes que reportaron y el
    // peor jitter visto. Se arma acá (antes con operadores JSONB de PostgreSQL).
    const jitter = jitterMs === null ? null : Math.round(jitterMs);
    await this.db.transaction().execute(async (trx) => {
      const stats = await trx.selectFrom('call_participants')
        .select((eb) => [eb.fn.avg('avg_latency_ms').as('rtt'), eb.fn.avg('avg_packet_loss').as('loss')])
        .where('call_id', '=', callId)
        .executeTakeFirst();
      const call = await trx.selectFrom('calls').select('quality_stats').where('id', '=', callId).executeTakeFirst();
      if (!call) return;
      const current = (call.quality_stats ?? {}) as Record<string, unknown>;
      const round = (v: unknown, digits = 0) => (v === null || v === undefined ? null : Number(Number(v).toFixed(digits)));
      const next = {
        ...current,
        avg_rtt_ms: round(stats?.rtt),
        avg_packet_loss_pct: round(stats?.loss, 2),
        max_jitter_ms: Math.max(Number(current.max_jitter_ms ?? 0), jitter ?? 0),
      };
      await trx.updateTable('calls').set({ quality_stats: json(next) }).where('id', '=', callId).execute();
    });
  }

  /** Llamadas que todavía le están sonando a `userId` (no atendió ni rechazó). */
  async findRingingForUser(userId: string, maxAgeSeconds: number): Promise<CallRow[]> {
    return this.db.selectFrom('calls as c')
      .innerJoin('call_participants as cp', 'cp.call_id', 'c.id')
      .selectAll('c')
      .where('cp.user_id', '=', userId)
      .where('cp.status', '=', 'invited')
      .where('c.initiated_by', '<>', userId)
      .where('c.status', 'in', ['pending', 'ringing'])
      .where('c.initiated_at', '>', nowMinus(maxAgeSeconds, 'seconds'))
      .execute() as Promise<CallRow[]>;
  }

  async getParticipantIds(callId: string): Promise<string[]> {
    const rows = await this.db.selectFrom('call_participants').select('user_id').where('call_id', '=', callId).execute();
    return rows.map((r) => r.user_id);
  }

  async getParticipants(callId: string): Promise<ParticipantWithUser[]> {
    return this.db.selectFrom('call_participants as cp')
      .innerJoin('users as u', 'u.id', 'cp.user_id')
      .selectAll('cp')
      .select(['u.username', 'u.display_name', 'u.avatar_object_key'])
      .where('cp.call_id', '=', callId)
      .orderBy('cp.invited_at')
      .execute() as unknown as Promise<ParticipantWithUser[]>;
  }

  async findByConversation(
    conversationId: string,
    { limit = 20, offset = 0 }: { limit?: number; offset?: number } = {},
  ): Promise<CallRow[]> {
    return this.db.selectFrom('calls').selectAll()
      .where('conversation_id', '=', conversationId)
      .orderBy('initiated_at', 'desc')
      .limit(limit).offset(offset)
      .execute() as Promise<CallRow[]>;
  }

  // Historial global de un usuario: todas las llamadas en las que participó,
  // a través de cualquier conversación, con el nombre a mostrar resuelto.
  async findByUser(
    userId: string,
    { limit = 50, offset = 0, filter }: { limit?: number; offset?: number; filter?: string } = {},
  ): Promise<CallHistoryRow[]> {
    let q = this.db.selectFrom('calls as c')
      .innerJoin('call_participants as cp', (j) => j.onRef('cp.call_id', '=', 'c.id').on('cp.user_id', '=', userId))
      .leftJoin('conversations as conv', 'conv.id', 'c.conversation_id')
      .leftJoinLateral(
        (eb) => eb.selectFrom('conversation_members as cm2')
          .innerJoin('users as u', 'u.id', 'cm2.user_id')
          .select(['u.display_name', 'u.avatar_object_key'])
          .whereRef('cm2.conversation_id', '=', 'conv.id')
          .where('cm2.user_id', '<>', userId)
          // Sólo en directos; adentro para que sirva como OUTER APPLY en SQL Server.
          .where(sql<boolean>`conv.type = 'direct'`)
          .limit(1)
          .as('other'),
        (j) => j.onTrue(),
      )
      .selectAll('c')
      .select([
        'conv.type as conversation_type',
        'conv.name as conversation_name',
        'other.display_name as other_display_name',
        'other.avatar_object_key as other_avatar_key',
      ])
      .where('cp.user_id', '=', userId);
    if (filter === 'missed') q = q.where('c.status', 'in', ['missed', 'rejected', 'failed']);
    return q.orderBy('c.initiated_at', 'desc')
      .limit(limit).offset(offset)
      .execute() as unknown as Promise<CallHistoryRow[]>;
  }

  async findActiveByUser(userId: string): Promise<CallRow[]> {
    return this.db.selectFrom('calls as c')
      .innerJoin('call_participants as cp', 'cp.call_id', 'c.id')
      .selectAll('c')
      .where('cp.user_id', '=', userId)
      .where('c.status', 'in', ['pending', 'ringing', 'active'])
      .orderBy('c.initiated_at', 'desc')
      .execute() as Promise<CallRow[]>;
  }

  /** La llamada va por el SFU: anota el servidor y la sala. */
  async setSfuRoom(id: string, serverHost: string, roomId: string): Promise<CallRow> {
    const row = await this.db.updateTable('calls')
      .set({ server_host: serverHost, room_id: roomId })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return row as CallRow;
  }

  // ── Grabaciones (LiveKit Egress) ──────────────────────────────────────────

  async createRecording(
    { call_id, started_by, egress_id, consented_by }: {
      call_id: string; started_by: string; egress_id: string; consented_by: string[];
    },
  ): Promise<RecordingRow> {
    const row = await this.db.insertInto('call_recordings')
      .values({ call_id, started_by, egress_id, consented_by: json(consented_by), status: 'recording' })
      .returningAll()
      .executeTakeFirstOrThrow();
    return row as RecordingRow;
  }

  /** La grabación en curso (o terminando de procesarse) de una llamada. */
  async findActiveRecording(callId: string): Promise<RecordingRow | null> {
    const row = await this.db.selectFrom('call_recordings').selectAll()
      .where('call_id', '=', callId)
      .where('status', '=', 'recording')
      .orderBy('started_at', 'desc')
      .limit(1)
      .executeTakeFirst();
    return (row as RecordingRow | undefined) ?? null;
  }

  async findRecordingByEgress(egressId: string): Promise<RecordingRow | null> {
    const row = await this.db.selectFrom('call_recordings').selectAll()
      .where('egress_id', '=', egressId)
      .executeTakeFirst();
    return (row as RecordingRow | undefined) ?? null;
  }

  async updateRecording(
    id: string,
    patch: { status?: string; object_id?: string | null; error?: string | null; ended?: boolean },
  ): Promise<RecordingRow> {
    const { ended, ...rest } = patch;
    const row = await this.db.updateTable('call_recordings')
      .set({ ...rest, ...(ended && { ended_at: now() }) })
      .where('id', '=', id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return row as RecordingRow;
  }

  /** Suma a `consented_by` a quien entra con la grabación ya en marcha (vio el aviso). */
  async addConsent(id: string, userId: string): Promise<void> {
    const row = await this.db.selectFrom('call_recordings').select('consented_by').where('id', '=', id).executeTakeFirst();
    const current = (row?.consented_by as string[] | null) ?? [];
    if (current.includes(userId)) return;
    await this.db.updateTable('call_recordings')
      .set({ consented_by: json([...current, userId]) })
      .where('id', '=', id)
      .execute();
  }
}

export default new CallRepository();
