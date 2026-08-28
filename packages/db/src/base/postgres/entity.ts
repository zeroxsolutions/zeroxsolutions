import type { ExtraConfigColumn, IndexBuilder} from 'drizzle-orm/pg-core';
import { index, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';

/** The identifier, audit-timestamp and soft-delete columns spread into every domain table. */
export const baseTable = {
  id: uuid('id').primaryKey().$defaultFn(() => uuidv7()),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  deletedAt: timestamp('deleted_at'),
};

/** The audit-timestamp columns a table must expose to be indexed by {@link defaultIndexedBaseColumns}. */
export interface BaseTableShape {
  createdAt: ExtraConfigColumn;
  updatedAt: ExtraConfigColumn;
  deletedAt: ExtraConfigColumn;
}

/** Builds indexes over a table's created, updated and deleted timestamps, prefixed `idx_<tableName>_`. */
export function defaultIndexedBaseColumns<T extends BaseTableShape>(table: T, tableName: string): IndexBuilder[] {
  return [
    index(`idx_${tableName}_created_at`).on(table.createdAt),
    index(`idx_${tableName}_updated_at`).on(table.updatedAt),
    index(`idx_${tableName}_deleted_at`).on(table.deletedAt),
  ];
}
