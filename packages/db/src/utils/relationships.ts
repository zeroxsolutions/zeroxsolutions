import {
  createTableRelationsHelpers,
  extractTablesRelationalConfig,
  getTableUniqueName,
  type ExtractTablesWithRelations,
} from 'drizzle-orm';
import type { RelationTarget } from '@zeroxsolutions/query';
import { primaryKeyOf } from './read.js';

/** The relations a schema declares on one table, keyed by name, each with the type it reaches. */
export type RelationsOf<
  TSchema extends Record<string, unknown>,
  K extends keyof ExtractTablesWithRelations<TSchema>,
> = { readonly [R in keyof ExtractTablesWithRelations<TSchema>[K]['relations'] & string]: RelationTarget };

/**
 * The relations `schema` declares on the table exported as `table`, read the way `drizzle({ schema })` reads them: each
 * with the type its fieldset is keyed by (its table's SQL name), its primary key, and its own relations, read when a
 * path walks into them. A permit list names its relationships off it, so a relation added to the schema is one a
 * permit list can name without a second list to edit.
 *
 * @param table - the table's EXPORT name in `schema`, not its SQL name
 * @throws Error when `table` is no table export of `schema`
 */
export function relationsOf<
  TSchema extends Record<string, unknown>,
  K extends keyof ExtractTablesWithRelations<TSchema> & string,
>(schema: TSchema, table: K): RelationsOf<TSchema, K> {
  const { tables, tableNamesMap } = extractTablesRelationalConfig(schema, createTableRelationsHelpers);
  if (!Object.hasOwn(tables, table)) throw new Error(`"${table}" is no table export of the schema.`);

  const relationsAt = (key: string): Record<string, RelationTarget> =>
    Object.fromEntries(
      Object.entries(tables[key]?.relations ?? {}).map(([name, relation]) => {
        const target = tableNamesMap[getTableUniqueName(relation.referencedTable)] ?? relation.referencedTableName;
        return [name, targetAt(target)];
      }),
    );
  // `relations` is a getter: a schema's relations come back to the tables they left, so building them eagerly
  // would never end.
  const targetAt = (key: string): RelationTarget => {
    const config = tables[key];
    return {
      type: config?.dbName ?? key,
      primaryKey: config ? primaryKeyOf(config) : [],
      get relations(): Record<string, RelationTarget> {
        return relationsAt(key);
      },
    };
  };
  return relationsAt(table) as RelationsOf<TSchema, K>;
}
