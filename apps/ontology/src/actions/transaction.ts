import type { Kysely } from "kysely";
import type { Database } from "../db.ts";

/**
 * Runs `fn` in a transaction. If `db` already IS a transaction (e.g. an action triggered by an approved proposal runs inside
 * the approval's transaction), `fn` joins it: Kysely cannot nest transactions, and joining is what makes the whole chain atomic.
 */
export function inTransaction<T>(db: Kysely<Database>, fn: (trx: Kysely<Database>) => Promise<T>): Promise<T> {
  return db.isTransaction ? fn(db) : db.transaction().execute((trx) => fn(trx));
}
