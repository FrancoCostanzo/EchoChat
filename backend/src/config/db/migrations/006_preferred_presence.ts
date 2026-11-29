// Separa la presencia elegida por el usuario (`preferred_presence`) de la
// presencia efectiva que ven los demás (`presence`). Sin esto, reconectar un
// socket pisa el modo "desconectado" (invisible), y cerrar la app pisa un
// estado manual como "ocupado" o "no molestar".
import { sql, type Kysely } from 'kysely';
import { t, onPostgres } from '../schema';

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema.alterTable('users')
    .addColumn('preferred_presence', t.varchar(20), (c) => c.notNull().defaultTo('online'))
    .execute();

  await db.schema.alterTable('users')
    .addCheckConstraint(
      'users_preferred_presence_check',
      sql.raw("preferred_presence IN ('online', 'offline', 'away', 'busy', 'dnd')"),
    )
    .execute();

  // Conserva estados manuales ya elegidos en instancias existentes.
  await db.updateTable('users')
    .set((eb) => ({ preferred_presence: eb.ref('presence') }))
    .where('presence', 'in', ['away', 'busy', 'dnd'])
    .execute();

  await onPostgres(db, (db) =>
    sql.raw("COMMENT ON COLUMN users.preferred_presence IS 'Estado preferido del usuario cuando tiene al menos un dispositivo conectado (online/away/busy/dnd/offline=invisible).'").execute(db),
  );
}
