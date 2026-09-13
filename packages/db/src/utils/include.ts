import { getTableColumns, getTableName, getViewName, getViewSelectedFields, isView, type Table, type View } from 'drizzle-orm';

/** An include path named a relation the schema does not hold. */
export class UnknownIncludePath extends Error {
  constructor(readonly path: string) {
    super(`Including "${path}" is not supported.`);
  }
}

/** One relation, narrowed to what walking a path needs. */
interface RelationTarget {
  referencedTableName: string;
}

/** A column, narrowed to what picking it needs. */
interface ColumnTarget {
  name: string;
}

/** The relational metadata drizzle computes when the client is built (`db._.schema`), narrowed the same way. */
export interface RelationalTables {
  [exportName: string]: {
    dbName: string;
    columns: Record<string, ColumnTarget>;
    primaryKey: readonly ColumnTarget[];
    relations: Record<string, RelationTarget>;
  };
}

/** What a finder was asked to load, as its options carry it. */
export interface RelationalReadOptions {
  /** Fieldsets keyed by table name; a table with none loads every column. */
  fields?: Readonly<Record<string, readonly string[] | undefined>>;
  /** Relation paths, dot-separated as the wire states them. */
  include?: readonly string[];
  /** Root columns loaded on top of the root fieldset; never narrows it. */
  columns?: Readonly<Record<string, boolean | undefined>>;
  /** A relational config the caller spells out, winning over `include` wherever both name a relation. */
  with?: unknown;
}

/** One level of drizzle's relational config: the columns it selects, and the relations it loads under it. */
export interface RelationalRead {
  /** Absent where every column loads. */
  columns?: Record<string, true>;
  /** Absent where no relation loads, which is what lets a finder take the plain `select()` path. */
  with?: Record<string, unknown>;
}

/**
 * A single table or view described the way {@link RelationalTables} describes one, for a read given no schema.
 *
 * A view declares no primary key of its own; the key it reads under is whichever selected column is a primary key of
 * the table it was selected from.
 */
export function describeTable(table: Table | View): RelationalTables[string] {
  const view = isView(table);
  const columns = (view ? getViewSelectedFields(table) : getTableColumns(table)) as Record<
    string,
    ColumnTarget & { primary?: boolean }
  >;
  return {
    dbName: view ? getViewName(table) : getTableName(table),
    columns,
    primaryKey: Object.values(columns).filter((column) => column.primary),
    relations: {},
  };
}

/**
 * `selectable` narrowed to the keys a {@link RelationalRead} level selects, for a plain `select()`.
 *
 * @param columns - a level's `columns`; absent, every one of `selectable` is kept
 */
export function selectedColumns<TSelectable extends Record<string, unknown>>(
  selectable: TSelectable,
  columns: Readonly<Record<string, true>> | undefined,
): TSelectable {
  if (!columns) return selectable;
  return Object.fromEntries(Object.entries(selectable).filter(([key]) => columns[key])) as TSelectable;
}

/**
 * What one finder call loads: resolved against the relational schema `executor` was built with where the repository
 * has a `queryKey`, and against its own table alone where it has not - so a fieldset still narrows the row.
 *
 * @param executor - the drizzle client or transaction the call runs on; its `_.schema` is drizzle's relational config
 * @throws when `include` is given and the repository has no `queryKey`, or its client no schema
 * @throws {@link UnknownIncludePath} as {@link buildRelationalRead} does
 */
export function resolveRelationalRead(
  executor: unknown,
  queryKey: PropertyKey | undefined,
  table: Table | View,
  options: RelationalReadOptions | undefined,
): RelationalRead {
  if (!options) return {};
  const tables = (executor as { _?: { schema?: RelationalTables } } | undefined)?._?.schema;
  if (queryKey !== undefined && tables) return buildRelationalRead(tables, String(queryKey), options);
  if (options.include?.length) {
    throw new Error('"include" needs a queryKey and a client built with its schema.');
  }
  const described = describeTable(table);
  return buildRelationalRead({ [described.dbName]: described }, described.dbName, options);
}

/**
 * Resolves a read into drizzle's relational config: `fields` into each level's `columns`, `include` into nested
 * `with`, then `columns` and `with` as the caller spelled them.
 *
 * - A fieldset selects its columns and the table's primary key; a relation it names loads that relation's primary keys,
 *   which is the linkage a relationship publishes. A name that is neither loads nothing: the permit-list and the
 *   `TableQuery` type are what refuse one.
 * - An included relation replaces any linkage the fieldset gave it, and loads under its own table's fieldset.
 *
 * @param rootTable - the EXPORT name of the table the read starts from, not its table name
 * @throws {@link UnknownIncludePath} naming the path up to and including the segment that failed - drizzle@0.45.1
 *   raises on a relation it does not hold too, but as `Cannot read properties of undefined (reading
 *   'referencedTable')`, naming neither the path nor the relation
 */
export function buildRelationalRead(
  tables: RelationalTables,
  rootTable: string,
  options: RelationalReadOptions,
): RelationalRead {
  // A relation names its target by TABLE name while `tables` is keyed by EXPORT name; looking the
  // target up directly reads as "no such relation" wherever the two differ.
  const byTableName = new Map(Object.entries(tables).map(([key, table]) => [table.dbName, key]));
  const exportNameOf = (relation: RelationTarget): string =>
    byTableName.get(relation.referencedTableName) ?? relation.referencedTableName;

  const primaryKeyOf = (tableKey: string): string[] => {
    const table = tables[tableKey];
    if (!table) return [];
    const names = new Set(table.primaryKey.map((column) => column.name));
    return Object.keys(table.columns).filter((key) => names.has(table.columns[key]?.name ?? ''));
  };
  const selecting = (keys: readonly string[]): Record<string, true> =>
    Object.fromEntries(keys.map((key) => [key, true as const]));

  const levelOf = (tableKey: string): RelationalRead => {
    const table = tables[tableKey];
    const fieldset = table ? options.fields?.[table.dbName] : undefined;
    if (!table || fieldset === undefined) return {};

    const level: RelationalRead = {
      columns: selecting([...primaryKeyOf(tableKey), ...fieldset.filter((name) => name in table.columns)]),
    };
    for (const name of fieldset) {
      const relation = table.relations[name];
      if (!relation) continue;
      level.with ??= {};
      level.with[name] = { columns: selecting(primaryKeyOf(exportNameOf(relation))) };
    }
    return level;
  };

  const root = levelOf(rootTable);
  const included = new Set<RelationalRead>();

  for (const path of options.include ?? []) {
    let tableKey = rootTable;
    let level = root;
    const walked: string[] = [];

    for (const segment of path.split('.')) {
      walked.push(segment);
      const relation = tables[tableKey]?.relations[segment];
      if (!relation) throw new UnknownIncludePath(walked.join('.'));
      tableKey = exportNameOf(relation);

      level.with ??= {};
      let next = level.with[segment] as RelationalRead | undefined;
      if (next === undefined || !included.has(next)) {
        next = levelOf(tableKey);
        included.add(next);
        level.with[segment] = next;
      }
      level = next;
    }
  }

  if (root.columns) {
    for (const [key, loaded] of Object.entries(options.columns ?? {})) {
      if (loaded) root.columns[key] = true;
    }
  }
  if (options.with !== undefined) {
    root.with = { ...root.with, ...(options.with as Record<string, unknown>) };
  }
  return root;
}
