import type { SortField } from '@zeroxsolutions/query';
import { getTableColumns, is, type Column } from 'drizzle-orm';
import { getTableConfig as getPgTableConfig, PgTable, type TableConfig as PgTableConfig } from 'drizzle-orm/pg-core';
import {
  getTableConfig as getSQLiteTableConfig,
  type SQLiteTable,
  type TableConfig as SQLiteTableConfig,
} from 'drizzle-orm/sqlite-core';

type OrderableTable = PgTable<PgTableConfig> | SQLiteTable<SQLiteTableConfig>;

/**
 * The caller's sort followed by each primary key column it does not already name, ascending, so no
 * two rows tie and every page of a walk is cut from the same order.
 *
 * Kept apart from `buildOrderBy`, which a consumer applies one clause at a time to build its own
 * order: a key appended to each clause would land in the middle of that order. Kept out of
 * `utils/index.ts` too, which re-exports everything it names.
 */
export function totalOrder(table: OrderableTable, sort: SortField[] | undefined): SortField[] {
  const requested = sort ?? [];
  const named = new Set(requested.map((item) => item.field));
  const appended = primaryKeyFields(table)
    .filter((field) => !named.has(field))
    .map((field): SortField => ({ field, direction: 'asc' }));
  return [...requested, ...appended];
}

/**
 * The property keys of the table's primary key columns, in the order the key declares them.
 *
 * A property key and not the SQL name, because a `SortField` names a column the way
 * `getTableColumns` keys it. A composite key sets no column's `primary` flag, so it is read off the
 * table config instead, and matched back by SQL name: pg-core hands the key its own copies of the
 * columns, so the key's column objects are not the table's (drizzle-orm@0.45.1).
 */
function primaryKeyFields(table: OrderableTable): string[] {
  const columns: Record<string, Column> = getTableColumns(table);
  const fieldOf = new Map(Object.entries(columns).map(([field, column]) => [column.name, field]));
  const declared = Object.values(columns).filter((column) => column.primary);
  const composite = (is(table, PgTable) ? getPgTableConfig(table) : getSQLiteTableConfig(table)).primaryKeys[0]?.columns;
  const keyColumns: Column[] = declared.length > 0 ? declared : (composite ?? []);
  return keyColumns.flatMap((column) => fieldOf.get(column.name) ?? []);
}
