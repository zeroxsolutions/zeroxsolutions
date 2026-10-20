import type { FilterTree } from './filter.js';
import type { CollectionQueryPermits, ResourceQueryPermits } from './query-permits.js';

/** A single sort instruction. */
export interface SortField {
  field: string;
  direction: 'asc' | 'desc';
}

/** A resolved page window derived from `page[offset]` / `page[limit]`. */
export interface Pagination {
  offset: number;
  limit: number;
}

/** A parsed query, narrowed to what `CollectionQueryPermits` declared. */
export interface GuardedCollectionQuery<FilterItem> {
  offset: number;
  limit: number;
  sort: SortField[];
  filter: FilterTree<FilterItem>[];
  fields: Record<string, string[]>;
  include?: string[];
}

/** A query as data, ready to be rendered back onto a query string. */
export interface RenderableCollectionQuery<Leaf = unknown> {
  offset?: number;
  limit?: number;
  sort?: readonly SortField[];
  filter?: readonly FilterTree<Leaf>[];
  fields?: Readonly<Record<string, readonly string[]>>;
  include?: readonly string[];
}

/**
 * The two families that shape ONE document - which attributes come back per resource type, and which relationships are
 * compounded into it.
 *
 * A collection read permits these on top of its own, so this is the whole query a read-one endpoint has: there is no
 * page to walk and no ordering over a single row. {@link PermittedResourceQuery} is the same shape narrowed to one
 * permit-list's names.
 */
export interface ResourceQuery {
  fields: Record<string, string[]>;
  /** Absent where the client asked for no compound document at all; `[]` where it asked for one carrying nothing. */
  include?: string[];
}

/** One permit-list's fieldsets: its own type and field names where they are literals, any name where they widened. */
type PermittedFields<Fields> = string extends keyof Fields
  ? Record<string, string[]>
  : { [Type in keyof Fields]?: Fields[Type] extends readonly (infer Name)[] ? Name[] : never };

/** One permit-list's include paths, the same way. */
type PermittedInclude<Include> = [Include] extends [readonly (infer Path)[]] ? Path[] : never[];

/**
 * A read-one query holding only what the permit-list `P` names: what the guard answers under `P`, and what a caller
 * writes to an endpoint declaring `P` (`{ ... } satisfies PermittedResourceQuery<typeof permits>`).
 *
 * `P` narrows only where it was declared `as const`; a permit-list typed through `satisfies` alone keeps `string[]`
 * and narrows nothing. A field `P` lists under `computed` is not a name here - the guard removes it.
 */
export interface PermittedResourceQuery<P extends ResourceQueryPermits> {
  fields: PermittedFields<NonNullable<P['fields']>>;
  include?: PermittedInclude<NonNullable<P['include']>>;
}

/** A collection query holding only what `P` names in the two document families, its page, order and filter as guarded. */
export type PermittedCollectionQuery<FilterItem, P extends CollectionQueryPermits> = Omit<
  GuardedCollectionQuery<FilterItem>,
  'fields' | 'include'
> &
  PermittedResourceQuery<P>;
