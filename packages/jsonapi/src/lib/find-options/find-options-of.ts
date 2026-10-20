import type {
  ComputedRead,
  FilterTree,
  PermittedCollectionQuery,
  PermittedResourceQuery,
  RelationTarget,
  ResourceQueryPermits,
  SortField,
} from '@zeroxsolutions/query';

/**
 * What one level of a read loads, in the shape a base finder of `@zeroxsolutions/db` takes: columns absent load every
 * column, and a relation named under `relations` loads under its own read.
 */
export interface ReadOf {
  columns?: string[];
  relations?: Record<string, ReadOf>;
}

/** The finder options a guarded read-one query asks for. */
export interface ResourceFindOptions {
  read: ReadOf;
}

/** The finder options a guarded collection query asks for: the read, and its filter, order and page window. */
export interface CollectionFindOptions<Leaf> extends ResourceFindOptions {
  filter: FilterTree<Leaf>[];
  orderBy: SortField[];
  offset: number;
  limit: number;
}

/** The include paths under one level, keyed by the relation each next segment names. */
interface IncludeTree {
  [relation: string]: IncludeTree;
}

function includeTreeOf(paths: readonly string[] | undefined): IncludeTree {
  const root: IncludeTree = {};
  for (const path of paths ?? []) {
    let level = root;
    for (const segment of path.split('.')) level = level[segment] ??= {};
  }
  return root;
}

/** `a` and `b` joined, each name once, in the order they were first named. */
const union = (a: readonly string[], b: readonly string[]): string[] => [...new Set([...a, ...b])];

/**
 * Adds what a computed attribute is computed from to a level. Columns join where both name some; a level that names
 * none already loads every column, and a computed read naming none adds nothing to a level that names some.
 */
function mergeComputed(level: ReadOf, computed: ComputedRead): void {
  if (computed.columns !== undefined && level.columns !== undefined)
    level.columns = union(level.columns, computed.columns);
  for (const [name, nested] of Object.entries(computed.relations ?? {})) {
    level.relations ??= {};
    const existing = level.relations[name];
    if (existing) {
      mergeComputed(existing, nested);
      continue;
    }
    const added: ReadOf = nested.columns === undefined ? {} : { columns: [...nested.columns] };
    level.relations[name] = added;
    mergeComputed(added, { relations: nested.relations });
  }
}

/** The permits read for one guarded query: the fieldsets the guard filled, and the declaration they came from. */
interface Walk {
  fields: Readonly<Record<string, readonly string[] | undefined>>;
  permits: ResourceQueryPermits;
}

/**
 * One level of the read: its fieldset's columns, the linkage of each relationship it names, each facet as a level of
 * its own type, each included relation under its own type's fieldset, and what its computed attributes need.
 *
 * @param facetsLeft - the types the facets leading to this level left, which a facet of it may not return to
 */
function levelOf(
  walk: Walk,
  type: string,
  relations: Readonly<Record<string, RelationTarget>>,
  include: IncludeTree,
  path: string,
  facetsLeft: ReadonlySet<string> = new Set(),
): ReadOf {
  const level: ReadOf = {};
  const fieldset = walk.fields[type];
  const facets = new Set(walk.permits.facets?.[type] ?? []);

  if (fieldset !== undefined) {
    level.columns = fieldset.filter((name) => !Object.hasOwn(relations, name));
    for (const name of fieldset) {
      const target = Object.hasOwn(relations, name) ? relations[name] : undefined;
      if (!target) continue;
      level.relations ??= {};
      if (!facets.has(name)) {
        level.relations[name] = { columns: [...target.primaryKey] };
        continue;
      }
      // A facet's relations come back to the type it left, so a facet chain declared in a circle would never end.
      if (facetsLeft.has(target.type) || target.type === type) {
        throw new Error(`"${path}${name}" is a facet leading back to "${target.type}", which a facet above it left.`);
      }
      // A facet publishes no id, so its level holds only what its own type's fieldset names, its facets included.
      level.relations[name] = levelOf(
        walk,
        target.type,
        target.relations,
        {},
        `${path}${name}.`,
        new Set([...facetsLeft, type]),
      );
    }
  }

  for (const [name, below] of Object.entries(include)) {
    const target = Object.hasOwn(relations, name) ? relations[name] : undefined;
    if (!target) throw new Error(`"${path}${name}" names no relationship the permits' relationships declare.`);
    const included = levelOf(walk, target.type, target.relations, below, `${path}${name}.`);
    // An included resource publishes its id, which its type's fieldset never names.
    if (included.columns !== undefined) included.columns = union(target.primaryKey, included.columns);
    level.relations ??= {};
    level.relations[name] = included;
  }

  const computed = walk.permits.computed?.[type];
  if (computed !== undefined && !Array.isArray(computed)) {
    for (const read of Object.values(computed as Readonly<Record<string, ComputedRead>>)) mergeComputed(level, read);
  }
  return level;
}

/**
 * The finder options a guarded query asks for, built off the permits that guarded it: one function for every entity,
 * so no context declares a converter of its own.
 *
 * | The guarded query holds | The options carry |
 * | --- | --- |
 * | `fields[<type>]` naming columns | those columns in `read` |
 * | a relationship in a fieldset, not included | that relation in `read` with its primary key alone, the linkage it publishes |
 * | an `include` path | every relation on it in `read`, each under its own type's fieldset and its primary key |
 * | a facet in a fieldset | that relation in `read` with exactly the columns its own type's fieldset names, and each facet of that type the fieldset names, the same way |
 * | `filter`, `sort`, `offset`, `limit` | `filter`, `orderBy`, `offset` and `limit`, unchanged |
 *
 * Each computed attribute the permits map to a read loads that read on every query, whatever fieldset was sent.
 *
 * @param permits - the permits the query was guarded under; its `type` names the root type and its `relationships`
 *   (from `relationsOf` in `@zeroxsolutions/db/utils`) what each relationship reaches
 * @throws Error when the permits name no `type`, or an include path a relationship of theirs does not reach
 */
export function findOptionsOf<Leaf, P extends ResourceQueryPermits>(
  query: PermittedCollectionQuery<Leaf, P>,
  permits: P,
): CollectionFindOptions<Leaf>;
export function findOptionsOf<P extends ResourceQueryPermits>(
  query: PermittedResourceQuery<P>,
  permits: P,
): ResourceFindOptions;
export function findOptionsOf(
  query: {
    fields: object;
    // `unknown` because a permit list whose `include` widened types its paths so; each is a string at run time.
    include?: readonly unknown[];
    filter?: FilterTree<unknown>[];
    sort?: SortField[];
    offset?: number;
    limit?: number;
  },
  permits: ResourceQueryPermits,
): ResourceFindOptions | CollectionFindOptions<unknown> {
  if (permits.type === undefined) throw new Error('The permits name no `type` for the read to start from.');
  const walk: Walk = { fields: query.fields as Walk['fields'], permits };
  const read = levelOf(
    walk,
    permits.type,
    permits.relationships ?? {},
    includeTreeOf(query.include as readonly string[] | undefined),
    '',
  );
  if (query.limit === undefined) return { read };
  return {
    read,
    filter: query.filter ?? [],
    orderBy: query.sort ?? [],
    offset: query.offset ?? 0,
    limit: query.limit,
  };
}
