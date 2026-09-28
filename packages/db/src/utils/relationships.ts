import { createTableRelationsHelpers, extractTablesRelationalConfig, type ExtractTablesWithRelations } from 'drizzle-orm';

/** The relation names a schema declares on one table, as the map `permitsFor` takes for its relationship filters. */
export type RelationshipsOf<
  TSchema extends Record<string, unknown>,
  K extends keyof ExtractTablesWithRelations<TSchema>,
> = { readonly [R in keyof ExtractTablesWithRelations<TSchema>[K]['relations'] & string]: Record<never, never> };

/**
 * The relations `schema` declares on the table exported as `table`, read the way `drizzle({ schema })` reads them, so a
 * relation added to the schema is a relationship a permit list can name without a second list to edit.
 *
 * @param table - the table's EXPORT name in `schema`, not its SQL name
 * @throws Error when `table` is no table export of `schema`
 */
export function relationshipsOf<
  TSchema extends Record<string, unknown>,
  K extends keyof ExtractTablesWithRelations<TSchema> & string,
>(schema: TSchema, table: K): RelationshipsOf<TSchema, K> {
  const { tables } = extractTablesRelationalConfig(schema, createTableRelationsHelpers);
  const config = Object.hasOwn(tables, table) ? tables[table] : undefined;
  if (!config) throw new Error(`"${table}" is no table export of the schema.`);
  return Object.fromEntries(Object.keys(config.relations).map((name) => [name, {}])) as RelationshipsOf<TSchema, K>;
}
