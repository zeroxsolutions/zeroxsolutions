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
 * Resolves a flat list of JSON:API include paths into drizzle's nested relational config, refusing
 * any segment the schema cannot resolve.
 *
 * Drizzle does raise on a relation it does not hold, so this is not guarding against a silent wrong
 * read - it is guarding the message. What drizzle raises is `Cannot read properties of undefined
 * (reading 'referencedTable')`, naming neither the path nor the fact that a relation was the
 * problem; a caller debugging an include gets the same quality of answer as one debugging a filter.
 *
 * @param tables - the relational metadata, keyed by each table's export name
 * @param rootTable - the export name of the table the paths start from
 * @param include - the paths, dot-separated as the wire states them
 * @throws {@link UnknownIncludePath} naming the path up to and including the segment that failed
 */
export function buildRelationalWith(
  tables: RelationalTables,
  rootTable: string,
  include: readonly string[],
): Record<string, IncludeNode> {
  // A relation names its target by TABLE name while `tables` is keyed by EXPORT name, and the two
  // differ whenever a table's export name is not its table name. Looking the target up directly
  // resolves nothing there, which reads as "no such relation" on a path that is perfectly valid.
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
