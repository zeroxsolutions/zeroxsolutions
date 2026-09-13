import type {
  ExtractTablesWithRelations,
  FindTableByDBName,
  TableRelationalConfig,
  TablesRelationalConfig,
} from 'drizzle-orm';

/** How many relations deep {@link IncludePath} spells a path; a deeper one is spelled out with `with`. */
type IncludeDepth = 3;

/** Indexed by a depth, the depth one relation further in. */
type OneLess = [never, 0, 1, 2];

/**
 * Every dotted relation path that starts at `TTable`, up to three relations deep.
 *
 * A path may come back to a table it passed through (`author.books` from a book), so depth is what keeps the type
 * finite, not the tables visited.
 */
export type IncludePath<
  TSchema extends TablesRelationalConfig,
  TTable extends TableRelationalConfig,
  TDepth extends number = IncludeDepth,
> = [TDepth] extends [0]
  ? never
  : TTable extends TableRelationalConfig
    ? {
        [K in keyof TTable['relations'] & string]:
          | K
          | `${K}.${IncludePath<TSchema, FindTableByDBName<TSchema, TTable['relations'][K]['referencedTableName']>, OneLess[TDepth]>}`;
      }[keyof TTable['relations'] & string]
    : never;

/**
 * A JSON:API read of one table, typed off its drizzle schema: fieldsets keyed by TABLE name holding column and relation
 * names, include paths walked by relation name.
 *
 * Its shape is the query `@zeroxsolutions/query` guards, so a guarded query whose permit-list was declared `as const`
 * and checked with `satisfies TableQuery<typeof schema, '<export name>'>` passes to a finder without a cast. A
 * repository whose schema is not given types it by name only.
 */
export type TableQuery<
  TSchema extends Record<string, unknown>,
  TTableName extends keyof ExtractTablesWithRelations<TSchema>,
> = [TTableName] extends [never]
  ? {
      /** As the schema-typed branch below: keyed by table name, holding column and relation names. */
      fields?: Readonly<Record<string, readonly string[]>>;
      /** As the schema-typed branch below: relation paths, dot-separated. */
      include?: readonly string[];
    }
  : {
      /**
       * Fieldsets keyed by table name. A table given one loads those columns and its primary key, and each relation it
       * names loads the related primary keys; an empty one loads the primary key alone; a table given none loads every
       * column.
       */
      fields?: {
        [K in keyof ExtractTablesWithRelations<TSchema> as ExtractTablesWithRelations<TSchema>[K]['dbName']]?: readonly ((
          | keyof ExtractTablesWithRelations<TSchema>[K]['columns']
          | keyof ExtractTablesWithRelations<TSchema>[K]['relations']
        ) &
          string)[];
      };
      /** Relation paths, dot-separated; each relation loads under its own table's fieldset. Needs a `queryKey`. */
      include?: readonly IncludePath<ExtractTablesWithRelations<TSchema>, ExtractTablesWithRelations<TSchema>[TTableName]>[];
    };
