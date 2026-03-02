import { AnySQLiteColumn, index, text } from 'drizzle-orm/sqlite-core';

export const baseTable = {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  createdAt: text('created_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString()),
  updatedAt: text('updated_at')
    .notNull()
    .$defaultFn(() => new Date().toISOString())
    .$onUpdate(() => new Date().toISOString()),
  deletedAt: text('deleted_at'),
};

export interface BaseTableShape {
  createdAt: AnySQLiteColumn;
  updatedAt: AnySQLiteColumn;
  deletedAt: AnySQLiteColumn;
}

export function defaultIndexedBaseColumns<T extends BaseTableShape>(table: T, tableName: string) {
  return [
    index(`idx_${tableName}_created_at`).on(table.createdAt),
    index(`idx_${tableName}_updated_at`).on(table.updatedAt),
    index(`idx_${tableName}_deleted_at`).on(table.deletedAt),
  ];
}
