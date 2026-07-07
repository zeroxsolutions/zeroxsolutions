import type { AnySQLiteColumn} from 'drizzle-orm/sqlite-core';
import { index, text } from 'drizzle-orm/sqlite-core';
import { v7 as uuidv7 } from 'uuid';

/** Shared SQLite columns — a UUID primary key plus created, updated, and soft-delete timestamps — to spread into every table. */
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

/** Builds indexes over a table's created, updated, and deleted timestamp columns, prefixed with the table name. */
export function defaultIndexedBaseColumns<T extends BaseTableShape>(table: T, tableName: string) {
  return [
    index(`idx_${tableName}_created_at`).on(table.createdAt),
    index(`idx_${tableName}_updated_at`).on(table.updatedAt),
    index(`idx_${tableName}_deleted_at`).on(table.deletedAt),
  ];
}
