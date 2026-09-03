import type { FilterTree } from './filter.js';
import type { SortField } from './sort.js';

/** A parsed query, narrowed to what `CollectionQueryPermits` declared. */
export interface GuardedCollectionQuery<FilterItem> {
  offset: number;
  limit: number;
  sort: SortField[];
  filter: FilterTree<FilterItem>[];
  fields: Record<string, string[]>;
  include?: string[];
}

/** A query as data, ready to be rendered into whatever the callee's spelling expects. */
export interface RenderableCollectionQuery<Leaf = unknown> {
  offset?: number;
  limit?: number;
  sort?: readonly SortField[];
  filter?: readonly FilterTree<Leaf>[];
  fields?: Readonly<Record<string, readonly string[]>>;
  include?: readonly string[];
}
