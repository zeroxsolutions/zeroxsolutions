import { z } from 'zod';

/** A resolved page window derived from JSON:API `page[offset]` / `page[limit]`. */
export interface Pagination {
  offset: number;
  limit: number;
}

/** Defaults and caps applied when resolving a page window. */
export interface PaginationOptions {
  defaultLimit?: number;
  maxLimit?: number;
}

const intOrNaN = z.coerce.number().int().catch(Number.NaN);

/**
 * Parses JSON:API `page[offset]` / `page[limit]` into a clamped `{ offset, limit }`.
 * Missing or non-numeric values fall back to the defaults; the limit is clamped to `maxLimit`.
 *
 * @param raw - the flat query-string map (keys keep their JSON:API brackets)
 * @param options - page defaults and cap (`defaultLimit` 20, `maxLimit` 100)
 */
export function parsePagination(
  raw: Record<string, string | undefined>,
  options: PaginationOptions = {},
): Pagination {
  const { defaultLimit = 20, maxLimit = 100 } = options;
  const offsetRaw = intOrNaN.parse(raw['page[offset]']);
  const limitRaw = intOrNaN.parse(raw['page[limit]']);
  const offset = Number.isNaN(offsetRaw) ? 0 : Math.max(0, offsetRaw);
  const limit = Number.isNaN(limitRaw) ? defaultLimit : Math.min(Math.max(1, limitRaw), maxLimit);
  return { offset, limit };
}
