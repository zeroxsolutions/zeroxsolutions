import type { BaseQuery, QueryableFields } from './filter.js';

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
 * Rejects a `filter`/`sort` on any field outside a listable entity's {@link QueryableFields} whitelist by
 * raising a typed {@link InvalidQueryFilter} / {@link InvalidQuerySort}, so a client can never filter or
 * order by a hidden column (e.g. an access code); a no-op when every field is allowed. A repository finder
 * calls this before building SQL. The guard is transport-agnostic — it throws a plain `Error`; the calling
 * service's transport maps each error type to the wire.
 *
 * @param query - the request's parsed `filters` / `orderBy` (a no-op when `undefined`)
 * @param allow - the entity's filterable/sortable whitelist, keyed to its row type
 */
export function assertQueryableFields<TSelect>(
  query: Pick<BaseQuery, 'filters' | 'orderBy'> | undefined,
  allow: QueryableFields<TSelect>,
): void {
  // The typed key-unions widen to `string` for the runtime membership check against the
  // client-supplied field names (which are arbitrary strings).
  const filterable = allow.filterable as readonly string[];
  const sortable = allow.sortable as readonly string[];
  for (const condition of query?.filters ?? []) {
    if (!filterable.includes(condition.field)) {
      throw new InvalidQueryFilter(condition.field);
    }
  }
  for (const order of query?.orderBy ?? []) {
    if (!sortable.includes(order.field)) {
      throw new InvalidQuerySort(order.field);
    }
  }
}
