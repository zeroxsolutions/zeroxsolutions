import { z } from 'zod';
import type { Pagination, PaginationBounds } from '../../index.js';

const intOrNaN = z.coerce.number().int().catch(Number.NaN);

/**
 * Parses `page[offset]` / `page[limit]`, falling back to the defaults when a value is missing or not a number.
 * A `limit` past `maxLimit` is clamped down to it rather than refused - the one place this spelling's posture
 * differs from `/http`, which refuses instead.
 */
export function parsePagination(raw: Record<string, string | undefined>, bounds: PaginationBounds = {}): Pagination {
  const { defaultLimit = 20, maxLimit = 100 } = bounds;
  const offsetRaw = intOrNaN.parse(raw['page[offset]']);
  const limitRaw = intOrNaN.parse(raw['page[limit]']);
  const offset = Number.isNaN(offsetRaw) ? 0 : Math.max(0, offsetRaw);
  const limit = Number.isNaN(limitRaw) ? defaultLimit : Math.min(Math.max(1, limitRaw), maxLimit);
  return { offset, limit };
}
