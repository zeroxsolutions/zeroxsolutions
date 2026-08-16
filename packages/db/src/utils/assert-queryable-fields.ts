import type { GuardedCollectionQuery } from '@zeroxsolutions/query';
import type { FilterNode, FilterValue, QueryableFields } from './filter.js';
import { isFilterGroup } from './filter.js';

// The whitelist guard's typed errors — a `filter`/`sort` on a field outside the entity's whitelist. Plain
// `Error` subclasses carrying only the offending field name (no wire `code`, no HTTP status): a consuming
// service maps each error TYPE to a status + code at its transport. Kept here beside `assertQueryableFields`,
// the guard that raises them.

/** A `filter` targeted a field outside the entity's filterable whitelist. */
export class InvalidQueryFilter extends Error {
  constructor(field: string) {
    super(`Filtering by "${field}" is not supported.`);
  }
}

/** A `sort` targeted a field outside the entity's sortable whitelist. */
export class InvalidQuerySort extends Error {
  constructor(field: string) {
    super(`Sorting by "${field}" is not supported.`);
  }
}

/**
 * Walks the filter tree so a condition nested in a group is checked too - a flat walk reads a group's
 * absent `field` as the offending name and never reaches the child hiding under it.
 */
function assertFilterNodes(nodes: readonly FilterNode[], filterable: readonly string[]): void {
  for (const node of nodes) {
    if (isFilterGroup(node)) {
      assertFilterNodes(node.children, filterable);
    } else if (!filterable.includes(node.field)) {
      throw new InvalidQueryFilter(node.field);
    }
  }
}

/**
 * Rejects a `filter`/`sort` on any field outside a listable entity's {@link QueryableFields} whitelist by
 * raising a typed {@link InvalidQueryFilter} / {@link InvalidQuerySort}, so a client can never filter or
 * order by a hidden column (e.g. an access code); a no-op when every field is allowed. A repository finder
 * calls this before building SQL. The guard is transport-agnostic — it throws a plain `Error`; the calling
 * service's transport maps each error type to the wire.
 *
 * @param query - the parsed wire query, read for its `filter` / `sort` (a no-op when `undefined`)
 * @param allow - the entity's filterable/sortable whitelist, keyed to its row type
 */
export function assertQueryableFields<TSelect>(
  query: Partial<Pick<GuardedCollectionQuery<FilterValue>, 'filter' | 'sort'>> | undefined,
  allow: QueryableFields<TSelect>,
): void {
  // The typed key-unions widen to `string` for the runtime membership check against the
  // client-supplied field names (which are arbitrary strings).
  const filterable = allow.filterable as readonly string[];
  const sortable = allow.sortable as readonly string[];
  assertFilterNodes(query?.filter ?? [], filterable);
  for (const order of query?.sort ?? []) {
    if (!sortable.includes(order.field)) {
      throw new InvalidQuerySort(order.field);
    }
  }
}
