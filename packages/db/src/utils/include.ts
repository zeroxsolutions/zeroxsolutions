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

/** The relational metadata drizzle computes when the client is built, narrowed the same way. */
export interface RelationalTables {
  [exportName: string]: {
    dbName: string;
    relations: Record<string, RelationTarget>;
  };
}

/** A node of drizzle's nested relational config. */
interface IncludeNode {
  with: Record<string, IncludeNode>;
}

/**
 * Resolves a flat list of include paths into drizzle's nested relational config, refusing any
 * segment the schema cannot resolve.
 *
 * The guard is for the message, not the read: drizzle@0.45.1 already raises on a relation it does
 * not hold, but as `Cannot read properties of undefined (reading 'referencedTable')`, naming
 * neither the path nor the relation.
 *
 * @param rootTable - the EXPORT name of the table the paths start from, not its table name
 * @param include - the paths, dot-separated as the wire states them
 * @throws {@link UnknownIncludePath} naming the path up to and including the segment that failed
 */
export function buildRelationalWith(
  tables: RelationalTables,
  rootTable: string,
  include: readonly string[],
): Record<string, IncludeNode> {
  // A relation names its target by TABLE name while `tables` is keyed by EXPORT name; looking the
  // target up directly reads as "no such relation" wherever the two differ.
  const byTableName = new Map(Object.entries(tables).map(([key, table]) => [table.dbName, key]));

  const root: Record<string, IncludeNode> = {};
  for (const path of include) {
    let table = rootTable;
    let level = root;
    const walked: string[] = [];

    for (const segment of path.split('.')) {
      walked.push(segment);
      const relation = tables[table]?.relations?.[segment];
      if (!relation) throw new UnknownIncludePath(walked.join('.'));

      level[segment] ??= { with: {} };
      level = (level[segment] as IncludeNode).with;
      table = byTableName.get(relation.referencedTableName) ?? relation.referencedTableName;
    }
  }
  return root;
}
