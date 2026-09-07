import type { FilterTree } from './filter.js';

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
 * page to walk and no ordering over a single row. Nothing here is narrowed the way a filter leaf is read into its
 * field's type - both families are names all the way through, so the guard answers the shape it was handed and what it
 * decides is only what it REFUSES.
 */
export interface ResourceQuery {
  fields: Record<string, string[]>;
  /** Absent where the client asked for no compound document at all; `[]` where it asked for one carrying nothing. */
  include?: string[];
}
