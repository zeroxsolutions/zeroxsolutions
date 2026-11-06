import { and, getTableColumns, is, isNull, One, type Column, type SQL, type Table } from 'drizzle-orm';
import { getTableConfig as getPgTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { getTableConfig as getSQLiteTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import { orderOf, whereOf, type FieldContext } from '../utils/filter.js';
import {
  relationalConfig,
  type MatchOptions,
  type Read,
  type RelationalConfig,
  type RelationalMetadata,
  type RelationOrders,
} from '../utils/read.js';
import type { TableReads } from '../utils/reads.js';

/**
 * What every base repository reads with, whichever engine runs it: the table, its export name in the schema, and the
 * context's `READS`.
 */
export interface ReadSource {
  table: Table;
  queryKey: string | undefined;
  reads: Readonly<Record<string, TableReads | undefined>>;
  /** Postgres matches text with `ILIKE`; SQLite has none. */
  caseInsensitiveOperator: boolean;
}

/** The relational config a drizzle client was built with, or `undefined` for one built with no schema. */
export function metadataOf(executor: unknown): RelationalMetadata | undefined {
  const internals = (
    executor as { _?: { schema?: RelationalMetadata['tables']; tableNamesMap?: Record<string, string> } }
  )._;
  if (!internals?.schema || !internals.tableNamesMap) return undefined;
  return { tables: internals.schema, tableNamesMap: internals.tableNamesMap };
}

/**
 * The property keys of the table's primary key columns, in the order the key declares them.
 *
 * A composite key sets no column's `primary` flag, so it is read off the table config instead, and matched back by SQL
 * name: the key holds its own copies of the columns, so its column objects are not the table's (drizzle-orm@0.45.1).
 */
export function primaryKeyFields(table: Table): string[] {
  const columns: Record<string, Column> = getTableColumns(table);
  const fieldOf = new Map(Object.entries(columns).map(([field, column]) => [column.name, field]));
  const declared = Object.values(columns).filter((column) => column.primary);
  if (declared.length > 0) return declared.flatMap((column) => fieldOf.get(column.name) ?? []);
  const config = is(table, PgTable) ? getPgTableConfig(table) : getSQLiteTableConfig(table as SQLiteTable);
  return (config.primaryKeys[0]?.columns ?? []).flatMap((column) => fieldOf.get(column.name) ?? []);
}

/**
 * Each relation of the table that reaches one row through a column the table itself holds, mapped to that column: a
 * relationship filter compares the related row's id, which is that column's value.
 */
function relationKeysOf(source: ReadSource, metadata: RelationalMetadata | undefined): Record<string, Column> {
  if (!metadata || source.queryKey === undefined) return {};
  const relations = metadata.tables[source.queryKey]?.relations ?? {};
  const keys: Record<string, Column> = {};
  for (const [name, relation] of Object.entries(relations)) {
    const fields = is(relation, One) ? relation.config?.fields : undefined;
    if (fields?.length === 1 && fields[0]) keys[name] = fields[0];
  }
  return keys;
}

/** What resolving a filter or an order name of this table needs, decided at `at` against `context`. */
export function fieldContextOf(
  source: ReadSource,
  executor: unknown,
  options: Pick<MatchOptions, 'at' | 'context'> | undefined,
): FieldContext {
  const metadata = metadataOf(executor);
  return {
    columns: getTableColumns(source.table),
    relationKeys: relationKeysOf(source, metadata),
    virtual: (source.queryKey !== undefined ? source.reads[source.queryKey]?.virtual : undefined) ?? {},
    nulls: (source.queryKey !== undefined ? source.reads[source.queryKey]?.nulls : undefined) ?? {},
    at: options?.at ?? new Date(),
    context: options?.context,
    caseInsensitiveOperator: source.caseInsensitiveOperator,
  };
}

/** The root table's soft-delete condition, unless the read asks for marked rows or the table marks none. */
export function liveCondition(table: Table, softDeleted: boolean | undefined): SQL | undefined {
  const columns: Record<string, Column> = getTableColumns(table);
  return !softDeleted && columns['deletedAt'] ? isNull(columns['deletedAt']) : undefined;
}

/** A finder's own `where`, the caller's filter and the soft-delete condition, joined. */
export function conditionOf(
  source: ReadSource,
  executor: unknown,
  where: SQL | undefined,
  options: MatchOptions | undefined,
): SQL | undefined {
  const context = fieldContextOf(source, executor, options);
  return and(where, whereOf(context, options?.filter), liveCondition(source.table, options?.softDeleted));
}

/** The order a read of many rows runs in, the primary key appended. */
export function orderClausesOf(
  source: ReadSource,
  executor: unknown,
  options:
    | ({ orderBy?: readonly { field: string; direction: 'asc' | 'desc' }[] } & Pick<MatchOptions, 'at' | 'context'>)
    | undefined,
): SQL[] {
  return orderOf(fieldContextOf(source, executor, options), options?.orderBy, primaryKeyFields(source.table));
}

/** Whether a read loads any relation, which only drizzle's relational query can. */
export function loadsRelations(read: Read | undefined): boolean {
  return read?.relations !== undefined && Object.keys(read.relations).length > 0;
}

/**
 * The relational config a read resolves into, for drizzle's `findFirst` / `findMany`.
 *
 * @throws Error when the repository has no `queryKey` or its client no schema, which a relation needs
 */
export function relationalReadOf(
  source: ReadSource,
  executor: unknown,
  read: Read | undefined,
): Pick<RelationalConfig, 'columns' | 'with'> {
  const metadata = metadataOf(executor);
  if (source.queryKey === undefined || !metadata) {
    throw new Error('A read loading a relation needs a queryKey and a client built with its schema.');
  }
  const orders: RelationOrders = Object.fromEntries(
    Object.entries(source.reads).map(([key, declared]) => [key, declared?.orderBy]),
  );
  return relationalConfig(metadata, orders, source.queryKey, read);
}

/** The relational query delegate drizzle builds for the table exported as `queryKey`. */
export function queryDelegateOf<TDelegate>(executor: unknown, queryKey: string): TDelegate {
  const queries = (executor as { query: Record<string, TDelegate | undefined> }).query;
  const delegate = Object.hasOwn(queries, queryKey) ? queries[queryKey] : undefined;
  if (!delegate) throw new Error(`Invalid queryKey: ${queryKey}`);
  return delegate;
}
