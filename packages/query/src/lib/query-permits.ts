import type { ZodType } from 'zod';
import type { FilterTree, FilterTreeBounds } from './filter.js';
import type { SortField } from './sort.js';
import type { PaginationOptions } from './pagination.js';

/** What a client may ask of one attribute. */
export interface FilterableField<Op extends string = string> {
  /**
   * Operators permitted here. Per-operator rather than per-field, because they differ in what they
   * leak: `equals` on a code answers one guess, `contains` answers a prefix at a time.
   */
  operators: readonly Op[];
  /** The type this field holds. Wire values are text or loose JSON until this reads them. */
  type?: ZodType;
}

/**
 * What a client may address on a collection read.
 *
 * **One declaration serves both wire spellings.** It says what may be filtered, sorted, selected and
 * included - never how a client writes it down - so the same spec guards a JSON query and a
 * bracket-grammar one, and moving between them changes no permit-list.
 *
 * `Field` and `Op` default to `string`, which checks nothing. **Bind them**: pass the row's key union
 * so dropping a column turns every collection read naming it red, and the executor's operator union
 * so a typo is a compile error rather than a `400` nobody sees until a client sends that filter. They
 * are type parameters and not a fixed vocabulary because this package names no operator - the
 * executor does, and a permit-list that hardcoded one executor's verbs could not describe another's.
 */
export interface CollectionQuerySpec<
  FilterItem extends ZodType = ZodType,
  Field extends string = string,
  Op extends string = string,
> extends PaginationOptions,
    FilterTreeBounds {
  /** Attribute names a client may sort by. */
  sortable?: readonly Field[];
  /** Attributes a client may filter, each with the operators it permits. */
  filterable?: Readonly<Partial<Record<Field, FilterableField<Op>>>>;
  /**
   * Schema every condition must satisfy - pass the executor's filter vocabulary (the house
   * `filterValueSchema`, or your own). This package never names an operator: the vocabulary belongs
   * to whoever executes the filter.
   */
  filterItem?: FilterItem;
  /** Field names a client may request per resource type. */
  fields?: Readonly<Record<string, readonly string[]>>;
  /** Relationship paths a client may include. Each included resource is its own authorization decision. */
  include?: readonly string[];
}

/** A parsed query, narrowed to what the declaration permits. */
export interface GuardedCollectionQuery<FilterItem> {
  offset: number;
  limit: number;
  sort: SortField[];
  filter: FilterTree<FilterItem>[];
  fields: Record<string, string[]>;
  include: string[];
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
