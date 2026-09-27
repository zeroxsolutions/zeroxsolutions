import type { GuardedCollectionQuery } from '@zeroxsolutions/query';
import type { FilterNode, FilterValue, QueryableFields } from './filter.js';
import { isFilterGroup } from './filter.js';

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

/** Walks the tree so a condition nested in a group is checked too, not just the root nodes. */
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
 * Rejects a `filter`/`sort` on any field outside a listable entity's {@link QueryableFields} whitelist,
 * so a client can never filter or order by a hidden column. A repository finder calls this before
 * building SQL.
 *
 * @param query - the parsed wire query, read for its `filter` / `sort` (a no-op when `undefined`)
 * @param resolved - the names a resolver answers, which no row key could list
 * @throws {@link InvalidQueryFilter} naming the first filtered field outside `allow.filterable` and
 *   `resolved.filterable`
 * @throws {@link InvalidQuerySort} naming the first sorted field outside `allow.sortable` and
 *   `resolved.sortable`
 */
export function assertQueryableFields<TSelect>(
  query: Partial<Pick<GuardedCollectionQuery<FilterValue>, 'filter' | 'sort'>> | undefined,
  allow: QueryableFields<TSelect>,
  resolved: { filterable?: readonly string[]; sortable?: readonly string[] } = {},
): void {
  // Widened to `string`: the membership check runs against client-supplied names, not keys of TSelect.
  const filterable = [...(allow.filterable as readonly string[]), ...(resolved.filterable ?? [])];
  const sortable = [...(allow.sortable as readonly string[]), ...(resolved.sortable ?? [])];
  assertFilterNodes(query?.filter ?? [], filterable);
  for (const order of query?.sort ?? []) {
    if (!sortable.includes(order.field)) {
      throw new InvalidQuerySort(order.field);
    }
  }
}
