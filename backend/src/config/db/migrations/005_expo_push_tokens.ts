// Notificaciones push de la app móvil (Expo). Un teléfono no tiene suscripción
// Web Push (endpoint + claves) sino un token de Expo, que el servicio de Expo
// usa para llegar por FCM (Android) o APNs (iOS); por eso va en su propia tabla.
import { sql, type Kysely } from 'kysely';
import { t, d, onPostgres } from '../schema';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.createTable('expo_push_tokens')
    .addColumn('id', t.uuid(), (c) => c.notNull().defaultTo(d.uuid()))
    .addColumn('user_id', t.uuid(), (c) => c.notNull())
    .addColumn('token', t.keyText(255), (c) => c.notNull())
    .addColumn('platform', t.varchar(10))
    .addColumn('device_name', t.varchar(255))
    .addColumn('created_at', t.timestamptz(), (c) => c.notNull().defaultTo(d.now()))
    .addColumn('last_used_at', t.timestamptz())
    .addColumn('failure_count', t.smallint(), (c) => c.notNull().defaultTo(0))
    .addUniqueConstraint('expo_push_tokens_token_key', ['token'])
    .addPrimaryKeyConstraint('expo_push_tokens_pkey', ['id'])
    .execute();

  await db.schema.alterTable('expo_push_tokens')
    .addForeignKeyConstraint('expo_push_tokens_user_id_fkey', ['user_id'], 'users', ['id'], (fk) => fk.onDelete('cascade'))
    .execute();

  await db.schema.createIndex('idx_expo_push_tokens_user')
    .on('expo_push_tokens')
    .column('user_id')
    .execute();

  await onPostgres(db, (db) =>
    sql.raw("COMMENT ON TABLE expo_push_tokens IS 'Teléfonos con la app móvil registrados para recibir push vía Expo.'").execute(db),
  );
}
