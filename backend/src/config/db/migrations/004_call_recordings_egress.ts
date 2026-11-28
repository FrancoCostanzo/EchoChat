// Grabaciones de llamadas con LiveKit Egress (Fase 5.4). Mientras se graba
// todavía no hay archivo, así que `object_id` pasa a admitir NULL; se suman el
// id del egress (para pararlo y para casar el webhook) y el estado.
import { sql, type Kysely } from 'kysely';
import { t, onPostgres, onMssql } from '../schema';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('call_recordings')
    .addColumn('egress_id', t.varchar(100))
    .execute();
  await db.schema.alterTable('call_recordings')
    .addColumn('status', t.varchar(20), (c) => c.notNull().defaultTo('recording'))
    .execute();
  await db.schema.alterTable('call_recordings')
    .addColumn('error', t.text())
    .execute();
  await db.schema.alterTable('call_recordings')
    .addCheckConstraint('call_recordings_status_check', sql.raw("status IN ('recording', 'processing', 'ready', 'failed')"))
    .execute();
  await db.schema.createIndex('idx_call_recordings_egress')
    .on('call_recordings')
    .column('egress_id')
    .execute();

  await onPostgres(db, (db) => sql`ALTER TABLE call_recordings ALTER COLUMN object_id DROP NOT NULL`.execute(db));
  // SQL Server no deja cambiar la nulabilidad de una columna con FK: se suelta y se vuelve a crear.
  await onMssql(db, async (db) => {
    await sql`ALTER TABLE call_recordings DROP CONSTRAINT call_recordings_object_id_fkey`.execute(db);
    await sql`ALTER TABLE call_recordings ALTER COLUMN object_id ${t.uuid()} NULL`.execute(db);
    await db.schema.alterTable('call_recordings')
      .addForeignKeyConstraint('call_recordings_object_id_fkey', ['object_id'], 'storage_objects', ['id'])
      .execute();
  });
}
