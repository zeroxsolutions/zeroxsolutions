import type { AnySQLiteColumn, IndexBuilder } from 'drizzle-orm/sqlite-core';
import { index, text } from 'drizzle-orm/sqlite-core';
import { v7 as uuidv7 } from 'uuid';

/** The created, updated and soft-delete timestamps every table carries, whatever identifies its rows. */
export const timestamps = {
  createdAt: text('created_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString())
    .$onUpdate(() => new Date().toISOString()),
  deletedAt: text('deleted_at'),
};

/** The surrogate uuid v7 primary key - `$type` it with the id the table mints. */
export const idColumn = text('id')
  .primaryKey()
  .$defaultFn(() => uuidv7());

/** The audit-timestamp columns a table must expose to be indexed by {@link timestampIndexes}. */
export interface TimestampColumns {
  createdAt: AnySQLiteColumn;
  updatedAt: AnySQLiteColumn;
  deletedAt: AnySQLiteColumn;
}

/** Builds indexes over a table's created, updated and deleted timestamps, prefixed `idx_<tableName>_`. */
export function timestampIndexes<T extends TimestampColumns>(table: T, tableName: string): IndexBuilder[] {
  return [
    index(`idx_${tableName}_created_at`).on(table.createdAt),
    index(`idx_${tableName}_updated_at`).on(table.updatedAt),
    index(`idx_${tableName}_deleted_at`).on(table.deletedAt),
  ];
}
