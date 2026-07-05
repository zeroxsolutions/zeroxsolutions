import { parseFields } from './fields.js';
import { parseFilter } from './filter.js';
import { parseInclude } from './include.js';
import { parsePagination, type PaginationOptions } from './pagination.js';
import { parseSort, type SortField } from './sort.js';

/** A normalized JSON:API query — the wire params translated into the house query vocabulary. */
export interface JsonApiQuery {
  offset: number;
  limit: number;
  sort: SortField[];
  filter: unknown[];
  fields: Record<string, string[]>;
  include: string[];
}

/**
 * Parses a raw JSON:API query-string map (Hono's `c.req.query()`) into a normalized {@link JsonApiQuery}.
 * `sort` entries mirror the house `OrderByValue` and `filter` items mirror `FilterValue`, so the result
 * feeds the existing repository finders directly.
 *
 * @param raw - the flat query-string map (keys keep their JSON:API brackets, e.g. `page[offset]`)
 * @param options - pagination defaults and cap
 */
export function parseJsonApiQuery(
  raw: Record<string, string | undefined>,
  options: PaginationOptions = {},
): JsonApiQuery {
  const { offset, limit } = parsePagination(raw, options);
  return {
    offset,
    limit,
    sort: parseSort(raw['sort']),
    filter: parseFilter(raw['filter']),
    fields: parseFields(raw),
    include: parseInclude(raw['include']),
  };
}
