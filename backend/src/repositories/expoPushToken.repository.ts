import BaseRepository from './base.repository';
import { upsert } from '../config/db/upsert';
import { now } from '../config/db/sql';
import type { Row } from '../types/rows';

export type ExpoPushTokenRow = Row<'expo_push_tokens'>;

/** Tokens de Expo de los teléfonos con la app móvil (ver push.service.ts). */
class ExpoPushTokenRepository extends BaseRepository<ExpoPushTokenRow> {
  constructor() {
    super('expo_push_tokens');
  }

  /**
   * Alta o refresco. El token identifica la instalación de la app: si ya
   * existía (otra cuenta en el mismo teléfono) se reasigna al usuario actual.
   */
  async upsert(
    userId: string,
    { token, platform, deviceName }: { token: string; platform: string | null; deviceName: string | null },
  ): Promise<ExpoPushTokenRow> {
    const values = { user_id: userId, platform, device_name: deviceName };
    const row = await upsert(this.db, {
      table: 'expo_push_tokens',
      values: { token, ...values },
      conflict: ['token'],
      update: { ...values, failure_count: 0 },
      returning: true,
    });
    return row as ExpoPushTokenRow;
  }

  async findByUser(userId: string): Promise<ExpoPushTokenRow[]> {
    return this.db.selectFrom('expo_push_tokens').selectAll()
      .where('user_id', '=', userId)
      .orderBy('created_at', 'desc')
      .execute() as Promise<ExpoPushTokenRow[]>;
  }

  /** De `userIds`, los que tienen al menos un teléfono registrado. */
  async filterSubscribedUserIds(userIds: string[]): Promise<string[]> {
    if (userIds.length === 0) return [];
    const rows = await this.db.selectFrom('expo_push_tokens').select('user_id').distinct()
      .where('user_id', 'in', userIds)
      .execute();
    return rows.map((r) => r.user_id);
  }

  async deleteByToken(token: string, userId?: string): Promise<void> {
    let q = this.db.deleteFrom('expo_push_tokens').where('token', '=', token);
    if (userId) q = q.where('user_id', '=', userId);
    await q.execute();
  }

  async markDelivered(id: string): Promise<void> {
    await this.db.updateTable('expo_push_tokens')
      .set({ last_used_at: now(), failure_count: 0 })
      .where('id', '=', id)
      .execute();
  }

  /** Suma un fallo; pasado el tope el token se da por muerto y se borra. */
  async markFailed(id: string, maxFailures: number): Promise<void> {
    const row = await this.db.selectFrom('expo_push_tokens').select('failure_count').where('id', '=', id).executeTakeFirst();
    if (!row) return;
    const failures = Number(row.failure_count) + 1;
    if (failures >= maxFailures) {
      await this.db.deleteFrom('expo_push_tokens').where('id', '=', id).execute();
      return;
    }
    await this.db.updateTable('expo_push_tokens').set({ failure_count: failures }).where('id', '=', id).execute();
  }
}

export default new ExpoPushTokenRepository();
