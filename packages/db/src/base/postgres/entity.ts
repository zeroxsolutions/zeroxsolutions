import { ExtraConfigColumn, index, timestamp, uuid } from 'drizzle-orm/pg-core';

export const baseTable = {
  id: uuid('id').primaryKey().defaultRandom(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  deletedAt: timestamp('deleted_at'),
};

export interface BaseTableShape {
  createdAt: ExtraConfigColumn;
  updatedAt: ExtraConfigColumn;
  deletedAt: ExtraConfigColumn;
}

export function defaultIndexedBaseColumns<T extends BaseTableShape>(table: T, tableName: string) {
  return [
    index(`idx_${tableName}_created_at`).on(table.createdAt),
    index(`idx_${tableName}_updated_at`).on(table.updatedAt),
    index(`idx_${tableName}_deleted_at`).on(table.deletedAt),
  ];
}
