import type { AnySQLiteColumn, IndexBuilder} from 'drizzle-orm/sqlite-core';
import { index, text } from 'drizzle-orm/sqlite-core';
import { v7 as uuidv7 } from 'uuid';

/** Shared SQLite columns spread into every table: a uuid v7 key, plus ISO 8601 audit timestamps. */
export const baseTable = {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  createdAt: text('created_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString())
    .$onUpdate(() => new Date().toISOString()),
  deletedAt: text('deleted_at'),
};

/** The audit-timestamp columns a table must expose to be indexed by {@link defaultIndexedBaseColumns}. */
export interface BaseTableShape {
  createdAt: AnySQLiteColumn;
  updatedAt: AnySQLiteColumn;
  deletedAt: AnySQLiteColumn;
}

/** Builds indexes over a table's created, updated and deleted timestamps, prefixed `idx_<tableName>_`. */
export function defaultIndexedBaseColumns<T extends BaseTableShape>(table: T, tableName: string): IndexBuilder[] {
  return [
    index(`idx_${tableName}_created_at`).on(table.createdAt),
    index(`idx_${tableName}_updated_at`).on(table.updatedAt),
    index(`idx_${tableName}_deleted_at`).on(table.deletedAt),
  ];
}
