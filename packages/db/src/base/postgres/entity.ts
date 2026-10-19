import type { ExtraConfigColumn, IndexBuilder } from 'drizzle-orm/pg-core';
import { index, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';

/**
 * The created, updated and soft-delete timestamps every table carries, whatever identifies its rows.
 * Each is `timestamptz`: a naked `timestamp` stores a wall-clock reading and is lossless only while
 * every writer happens to be UTC, which the column type is what carries forward.
 */
export const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
};

/** The surrogate uuid v7 primary key - `$type` it with the id the table mints. */
export const idColumn = uuid('id')
  .primaryKey()
  .$defaultFn(() => uuidv7());

/** The audit-timestamp columns a table must expose to be indexed by {@link timestampIndexes}. */
export interface TimestampColumns {
  createdAt: ExtraConfigColumn;
  updatedAt: ExtraConfigColumn;
  deletedAt: ExtraConfigColumn;
}

/** Builds indexes over a table's created, updated and deleted timestamps, prefixed `idx_<tableName>_`. */
export function timestampIndexes<T extends TimestampColumns>(table: T, tableName: string): IndexBuilder[] {
  return [
    index(`idx_${tableName}_created_at`).on(table.createdAt),
    index(`idx_${tableName}_updated_at`).on(table.updatedAt),
    index(`idx_${tableName}_deleted_at`).on(table.deletedAt),
  ];
}
