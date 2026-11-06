import {
  createTableRelationsHelpers,
  extractTablesRelationalConfig,
  type ExtractTablesWithRelations,
} from 'drizzle-orm';
import type { NullsPlacement, VirtualField } from './filter.js';
import type { ColumnName, OrderEntry } from './read.js';

/** What holds for one table whichever read reaches it. */
export interface TableReads<TColumn extends string = string, TContext = unknown, TOwnColumn extends string = string> {
  /** The order its rows load in as a relation that holds many; a relation's own `orderBy` replaces it. */
  orderBy?: readonly OrderEntry<TColumn>[];
  /** The filter and order names no column of it holds, each with the expression it becomes. */
  virtual?: Readonly<Record<string, VirtualField<TContext>>>;
  /**
   * Puts each listed column's NULL rows first or last, whether the sort is ascending or descending. Only the table's
   * own columns are accepted, so a misspelled name fails to compile; a `virtual` name declares its own `nulls`.
   */
  nulls?: Readonly<Partial<Record<TOwnColumn, NullsPlacement>>>;
}

/**
 * A context's reads, keyed by each table's EXPORT name in the schema. `TContext` types the request values its `virtual`
 * names are decided against.
 */
export type Reads<TSchema extends Record<string, unknown> = Record<string, unknown>, TContext = unknown> = {
  readonly [K in keyof ExtractTablesWithRelations<TSchema> & string]?: TableReads<
    ColumnName<TSchema, K>,
    TContext,
    keyof ExtractTablesWithRelations<TSchema>[K]['columns'] & string
  >;
};

/**
 * Declares, once per context, what holds for each table whichever read reaches it: the order its rows load in as a
 * relation, its `virtual` filter and order names, and where its columns' NULL rows sort. Every repository of the context hands the same value to its base.
 *
 * `TContext` is the shape of the `context` a finder is handed for its `virtual` names; each receives it, or
 * `undefined` where the caller handed none.
 *
 * @param schema - the schema barrel the repositories are typed by; each key is checked against it
 * @throws Error at declaration on a key that is no table export of `schema`, or an order or a `nulls` naming a column
 *   its table does not hold
 */
export function defineReads<TSchema extends Record<string, unknown>, TContext = unknown>(
  schema: TSchema,
  reads: Reads<TSchema, TContext>,
): Reads<TSchema, TContext> {
  const { tables } = extractTablesRelationalConfig(schema, createTableRelationsHelpers);
  for (const [key, declared] of Object.entries(reads) as [string, TableReads<string, TContext> | undefined][]) {
    const table = Object.hasOwn(tables, key) ? tables[key] : undefined;
    if (!table) throw new Error(`"${key}" is no table export of the schema.`);
    for (const entry of declared?.orderBy ?? []) {
      if (!Object.hasOwn(table.columns, entry.field)) {
        throw new Error(`"${key}" holds no column "${entry.field}" to order by.`);
      }
    }
    for (const field of Object.keys(declared?.nulls ?? {})) {
      if (!Object.hasOwn(table.columns, field)) {
        throw new Error(`"${key}" holds no column "${field}" to place NULLs for.`);
      }
    }
  }
  return reads;
}
