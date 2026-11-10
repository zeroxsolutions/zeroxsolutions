/**
 * The two write conflicts an aggregate repository's batch can meet, and how the handler that ran it tells them apart:
 * a root saved from a snapshot another write has moved past, and a value a unique index already holds.
 *
 * D1 runs a unit of work as one batch with no read snapshot, so a root's version is checked by the update itself, and
 * the batch is made to fail when that update matched no row. SQLite has no statement that raises on demand outside a
 * trigger, so the guard after the update inserts a row with the id left NULL when `changes()` is 0, which the id's NOT
 * NULL refuses, and the whole batch rolls back with it. The guard is proven on SQLite through the D1 fake, not on D1
 * itself.
 */
import { and, eq, getTableName, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import type { AnySQLiteColumn, SQLiteColumn, SQLiteTable, SQLiteUpdateSetSource } from 'drizzle-orm/sqlite-core';

/**
 * An aggregate root's table: it carries the id the root is saved by and the version a save checks. The id is a
 * text column, because under `INTEGER PRIMARY KEY` the guard's NULL becomes a fresh rowid and the batch does not fail.
 */
export type VersionedTable = SQLiteTable & { id: AnySQLiteColumn<{ data: string }>; version: SQLiteColumn };

/** The guard: it writes a row with a NULL id where the statement before it changed no row. */
function failUnlessChanged(db: DrizzleD1Database<Record<string, unknown>>, table: VersionedTable): BatchItem<'sqlite'> {
  return db.run(sql`insert into ${table} (${sql.identifier(table.id.name)}) select null where changes() = 0`);
}

/**
 * The statements that save an existing root: its update, only where the store still holds `version`, moving the
 * version on, and the guard that fails the batch when that update matched no row. They go first in the batch, so the
 * child sets written after them roll back with a refused root.
 *
 * @param root - the root's id, the version it was loaded at and the columns it owns
 * @param root.version - the version the root was loaded at
 * @param root.set - the columns the root owns; a `version` in it is overridden by the move to the next version
 */
export function versionedRootUpdate<T extends VersionedTable>(
  db: DrizzleD1Database<Record<string, unknown>>,
  table: T,
  root: { id: string; version: number; set: SQLiteUpdateSetSource<T> },
): [BatchItem<'sqlite'>, BatchItem<'sqlite'>] {
  return [
    db
      .update(table)
      .set({ ...root.set, version: sql`${table.version} + 1` })
      .where(and(eq(table.id, root.id), eq(table.version, root.version))),
    failUnlessChanged(db, table),
  ];
}

/**
 * The statements that delete an existing root: its delete, only where the store still holds `version`, and the guard
 * that fails the batch when that delete matched no row, so a root another write moved past is never deleted unseen.
 *
 * @param root - the root's id and the version it was loaded at
 * @param root.version - the version the root was loaded at
 */
export function versionedRootDelete<T extends VersionedTable>(
  db: DrizzleD1Database<Record<string, unknown>>,
  table: T,
  root: { id: string; version: number },
): [BatchItem<'sqlite'>, BatchItem<'sqlite'>] {
  return [
    db.delete(table).where(and(eq(table.id, root.id), eq(table.version, root.version))),
    failUnlessChanged(db, table),
  ];
}

/** Every message on `error` and the causes under it, since drizzle wraps the driver's error. */
function messagesOf(error: unknown): string[] {
  const messages: string[] = [];
  const seen = new Set<unknown>();
  for (let at = error; at instanceof Error && !seen.has(at); at = at.cause) {
    seen.add(at);
    messages.push(at.message);
  }
  return messages;
}

/**
 * Whether `error` is the guard of {@link versionedRootUpdate} or {@link versionedRootDelete} on `table` refusing a
 * root saved from a stale snapshot.
 *
 * SQLite names the first column, in declared order, that the guard's insert leaves NULL. The insert names only the id,
 * so that is the first NOT NULL column that has no default or is the id, which gets the guard's NULL whatever default
 * it declares. The message names the id only while no other NOT NULL column without a default is declared before it.
 */
export function isStaleRootWrite(error: unknown, table: VersionedTable): boolean {
  const first = getTableConfig(table).columns.find(
    (column) => column.notNull && (column.default === undefined || column.name === table.id.name),
  );
  if (!first) return false;
  const marker = 'NOT NULL constraint failed: ';
  const entry = `${getTableName(table)}.${first.name}`;
  return messagesOf(error).some((message) => {
    const at = message.indexOf(marker);
    if (at < 0) return false;
    return /^[^,:\s]+/.exec(message.slice(at + marker.length))?.[0] === entry;
  });
}

/**
 * Whether `error` is a unique index or key refusing a value in `column` that another row holds. A composite
 * index names every member, so each member answers true.
 */
export function isUniqueViolation(error: unknown, table: SQLiteTable, column: SQLiteColumn): boolean {
  const marker = 'UNIQUE constraint failed: ';
  const entry = `${getTableName(table)}.${column.name}`;
  return messagesOf(error).some((message) => {
    const at = message.indexOf(marker);
    if (at < 0) return false;
    const list = /^[^,:\s]+(?:, [^,:\s]+)*/.exec(message.slice(at + marker.length))?.[0] ?? '';
    return list.split(', ').includes(entry);
  });
}
