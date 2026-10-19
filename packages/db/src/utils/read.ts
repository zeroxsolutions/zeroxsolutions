import {
  asc,
  desc,
  getTableUniqueName,
  isNull,
  One,
  is,
  type Column,
  type ExtractTablesWithRelations,
  type Relation,
  type SQL,
  type TablesRelationalConfig,
} from 'drizzle-orm';
import type { FilterNode } from './filter.js';

/** The tables-with-relations view a drizzle schema expands into. */
type RelationalSchema<TSchema extends Record<string, unknown>> = ExtractTablesWithRelations<TSchema>;

/**
 * A column name of `TTableName`, offered by the editor and checked by the finder: any other string still compiles,
 * because a read built from a client's query names its columns at run time, and the finder refuses one the table does
 * not hold.
 */
export type ColumnName<TSchema extends Record<string, unknown>, TTableName extends keyof RelationalSchema<TSchema>> =
  | (keyof RelationalSchema<TSchema>[TTableName]['columns'] & string)
  | (string & {});

/** One order: a field, which a column or a `virtual` name of `READS` answers, and its direction. */
export interface OrderEntry<TField extends string = string> {
  field: TField;
  direction: 'asc' | 'desc';
}

/**
 * What one level of a read loads.
 *
 * - `columns` absent loads every column. On the root table, given columns load with its primary key beside them; on a
 *   relation, exactly the given columns load.
 * - `relations` names each relation to load, under its own read. A relation not named does not load.
 */
export interface Read<TColumn extends string = string> {
  columns?: readonly TColumn[];
  relations?: Readonly<Record<string, RelationRead>>;
}

/**
 * A relation's read: its columns and relations, the order its rows load in where it holds many, and whether its
 * soft-deleted rows load too. The order defaults to the one `READS` declares for its table, and its marked rows to
 * left out.
 */
export interface RelationRead extends Read {
  orderBy?: readonly OrderEntry[];
  softDeleted?: boolean;
}

/** The finder options that change which rows match, which is all a count reads. */
export interface MatchOptions {
  /** The condition tree a row must match. Root nodes join by `and`. */
  filter?: readonly FilterNode[];
  /** Whether marked rows of the root table match. */
  softDeleted?: boolean;
  /** The instant a `virtual` name of `READS` is decided at; the moment of the call where absent. */
  at?: Date;
  /** The request's own values a `virtual` name of `READS` is decided against, handed to it unchecked. */
  context?: unknown;
}

/** A read naming a column or a relation its table does not hold. */
export class UnknownReadName extends Error {
  constructor(readonly path: string) {
    super(`No column or relation answers "${path}".`);
  }
}

/** One table as drizzle's relational config holds it. */
type TableConfig = TablesRelationalConfig[string];

/** The relational config `drizzle({ schema })` computed, and the map from a table's unique name to its export name. */
export interface RelationalMetadata {
  tables: TablesRelationalConfig;
  tableNamesMap: Record<string, string>;
}

/** The order a table's rows load in as a relation, keyed by the table's export name. */
export type RelationOrders = Readonly<Record<string, readonly OrderEntry[] | undefined>>;

/** One level of drizzle's relational config, as a finder hands it to `findFirst` / `findMany`. */
export interface RelationalConfig {
  columns?: Record<string, true>;
  with?: Record<string, RelationalConfig>;
  where?: (fields: Record<string, Column>) => SQL | undefined;
  orderBy?: (fields: Record<string, Column>) => SQL[];
}

/** The property keys of a table's primary key columns, in the order its relational config lists them. */
export function primaryKeyOf(table: TableConfig): string[] {
  const names = new Set(table.primaryKey.map((column) => column.name));
  return Object.keys(table.columns).filter((key) => names.has(table.columns[key]?.name ?? ''));
}

/** The export name of the table a relation reaches, which is how the relational config keys it. */
export function targetOf(metadata: RelationalMetadata, relation: Relation): string {
  const unique = getTableUniqueName(relation.referencedTable);
  return metadata.tableNamesMap[unique] ?? relation.referencedTableName;
}

const selecting = (keys: readonly string[]): Record<string, true> =>
  Object.fromEntries(keys.map((key) => [key, true as const]));

/** The table at `key`, or the refusal naming the path that reached it. */
function tableAt(metadata: RelationalMetadata, key: string, path: string): TableConfig {
  const table = Object.hasOwn(metadata.tables, key) ? metadata.tables[key] : undefined;
  if (!table) throw new UnknownReadName(path);
  return table;
}

/** Refuses a column the table does not hold, reading own keys only: the name may have come from a client. */
function assertColumns(table: TableConfig, columns: readonly string[], path: string): void {
  for (const name of columns) {
    if (!Object.hasOwn(table.columns, name)) throw new UnknownReadName(`${path}.${name}`);
  }
}

/**
 * The order entries of a relation that holds many, its own or the one `READS` declares for its table, with each primary
 * key column it does not name appended, so two reads of one row load the set in one order.
 */
function relationOrder(table: TableConfig, entries: readonly OrderEntry[] | undefined, path: string) {
  const requested = entries ?? [];
  for (const entry of requested) {
    if (!Object.hasOwn(table.columns, entry.field)) throw new UnknownReadName(`${path}.${entry.field}`);
  }
  const named = new Set(requested.map((entry) => entry.field));
  const appended = primaryKeyOf(table)
    .filter((key) => !named.has(key))
    .map((key): OrderEntry => ({ field: key, direction: 'asc' }));
  const all = [...requested, ...appended];
  return (fields: Record<string, Column>): SQL[] =>
    all.map((entry) =>
      entry.direction === 'desc' ? desc(fields[entry.field] as Column) : asc(fields[entry.field] as Column),
    );
}

/** A relation's level of the relational config, walked from its own read. */
function relationLevel(
  metadata: RelationalMetadata,
  orders: RelationOrders,
  relation: Relation,
  read: RelationRead,
  path: string,
): RelationalConfig | undefined {
  const key = targetOf(metadata, relation);
  const table = tableAt(metadata, key, path);
  if (read.columns !== undefined) assertColumns(table, read.columns, path);
  if (read.columns !== undefined && read.columns.length === 0 && !read.relations) return undefined;

  const level: RelationalConfig = {};
  if (read.columns !== undefined && read.columns.length > 0) level.columns = selecting(read.columns);
  if (!read.softDeleted && Object.hasOwn(table.columns, 'deletedAt')) {
    level.where = (fields): SQL => isNull(fields['deletedAt'] as Column);
  }
  if (!is(relation, One)) level.orderBy = relationOrder(table, read.orderBy ?? orders[key], path);
  const nested = relationsOf(metadata, orders, table, read.relations, path);
  if (nested) level.with = nested;
  return level;
}

function relationsOf(
  metadata: RelationalMetadata,
  orders: RelationOrders,
  table: TableConfig,
  relations: Readonly<Record<string, RelationRead>> | undefined,
  path: string,
): Record<string, RelationalConfig> | undefined {
  if (!relations) return undefined;
  const levels: Record<string, RelationalConfig> = {};
  for (const [name, read] of Object.entries(relations)) {
    const relation = Object.hasOwn(table.relations, name) ? table.relations[name] : undefined;
    if (!relation) throw new UnknownReadName(`${path}.${name}`);
    const level = relationLevel(metadata, orders, relation, read, `${path}.${name}`);
    if (level) levels[name] = level;
  }
  return Object.keys(levels).length > 0 ? levels : undefined;
}

/**
 * A read resolved into drizzle's relational config for the table exported as `rootKey`: the root's columns with its
 * primary key, and each relation under its own read, its marked rows left out unless it asks for them and, where it
 * holds many, in its order.
 *
 * @throws {@link UnknownReadName} on a column or a relation the table it names does not hold
 */
export function relationalConfig(
  metadata: RelationalMetadata,
  orders: RelationOrders,
  rootKey: string,
  read: Read | undefined,
): Pick<RelationalConfig, 'columns' | 'with'> {
  const table = tableAt(metadata, rootKey, rootKey);
  const config: Pick<RelationalConfig, 'columns' | 'with'> = {};
  if (read?.columns !== undefined) {
    assertColumns(table, read.columns, rootKey);
    config.columns = selecting([...primaryKeyOf(table), ...read.columns]);
  }
  const nested = relationsOf(metadata, orders, table, read?.relations, rootKey);
  if (nested) config.with = nested;
  return config;
}

/**
 * The columns a read of a table with no relational config selects: those it names with the primary key beside them,
 * or every column.
 *
 * @throws {@link UnknownReadName} on a column the table does not hold, and on any relation, which needs the config
 */
export function plainColumns<TSelectable extends Record<string, unknown>>(
  selectable: TSelectable,
  primaryKey: readonly string[],
  read: Read | undefined,
  name: string,
): TSelectable {
  if (read?.relations && Object.keys(read.relations).length > 0) {
    throw new UnknownReadName(`${name}.${Object.keys(read.relations)[0]}`);
  }
  if (read?.columns === undefined) return selectable;
  for (const column of read.columns) {
    if (!Object.hasOwn(selectable, column)) throw new UnknownReadName(`${name}.${column}`);
  }
  const kept = new Set([...primaryKey, ...read.columns]);
  return Object.fromEntries(Object.entries(selectable).filter(([key]) => kept.has(key))) as TSelectable;
}
