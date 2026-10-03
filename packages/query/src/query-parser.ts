import type { ZodType } from 'zod';
import {
  type GuardedCollectionQuery,
  type Pagination,
  type PermittedCollectionQuery,
  type PermittedResourceQuery,
  type SortField,
} from './collection-query.js';
import { guardCollectionQuery, guardResourceQuery } from './guard-query.js';
import { MalformedQueryParam, QueryNotPermitted } from './query-error.js';
import {
  DEFAULT_MAX_LIMIT,
  type CollectionQueryPermits,
  type PaginationBounds,
  type ResourceQueryPermits,
} from './query-permits.js';
import { parseFilterTree } from './filter-params.js';
import { unprocessableQueryParams } from './bracket-params.js';

const OFFSET = /^\d+$/u;
const LIMIT = /^[1-9]\d*$/u;

/**
 * Reads `page[offset]` (a decimal integer from 0) and `page[limit]` (from 1). Any other text is refused rather than
 * read as the default, which would answer a page the client did not ask for. A `limit` past `maxLimit` is clamped to
 * it without an error, and `collectionLinks` steps its links by the limit used.
 *
 * @throws {@link QueryNotPermitted} naming the member that is not such an integer
 */
function parsePagination(raw: Record<string, string | undefined>, bounds: PaginationBounds = {}): Pagination {
  const { defaultLimit = 20, maxLimit = DEFAULT_MAX_LIMIT } = bounds;
  const offset = raw['page[offset]'];
  const limit = raw['page[limit]'];
  if (offset !== undefined && !OFFSET.test(offset)) {
    throw new QueryNotPermitted('page[offset]', 'page[offset] is a whole number from 0.');
  }
  if (limit !== undefined && !LIMIT.test(limit)) {
    throw new QueryNotPermitted('page[limit]', 'page[limit] is a whole number from 1.');
  }
  return {
    offset: offset === undefined ? 0 : Number(offset),
    limit: limit === undefined ? defaultLimit : Math.min(Number(limit), maxLimit),
  };
}
/** Parses a JSON:API `sort` param (`"-createdAt,name"`; leading `-` = descending) into ordered entries. */
function parseSort(sort: string | undefined): SortField[] {
  if (!sort) return [];
  return sort
  .split(',')
  .map((token) => token.trim())
  .filter(Boolean)
  .map((token) =>
    token.startsWith('-')
        ? { field: token.slice(1), direction: 'desc' as const }
        : { field: token, direction: 'asc' as const },
  );
}
const FIELDS_KEY = /^fields\[(?<type>[^\]]+)\]$/;

/**
 * Parses sparse-fieldset params (`fields[students]=displayName,gradeLevel`) into `{ [type]: string[] }`.
 * An EMPTY value means no fields of that type, not the type going unmentioned - conflating them returns every field
 * to a client that asked for none.
 */
function parseFields(raw: Record<string, string | undefined>): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
  const type = key.match(FIELDS_KEY)?.groups?.['type'];
  if (type === undefined || value === undefined) continue;
  fields[type] = value
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean);
  }
  return fields;
}
/**
 * Parses a JSON:API `include` param (`"class,enrollments"`) into relationship paths - `undefined` where the parameter
 * was not sent, which is not the same request as one sent empty.
 *
 * The standard makes the difference load-bearing: supplying `include` means the response "MUST be a compound document
 * with an `included` key - even if that `included` key holds an empty array", while omitting it leaves the document
 * with no such key.
 */
function parseInclude(include: string | undefined): string[] | undefined {
  if (include === undefined) return undefined;
  return include
  .split(',')
  .map((path) => path.trim())
  .filter(Boolean);
}

/**
 * Reads a query string - `page[limit]`, a comma-separated `sort`, and the labelled `filter` grammar - into the shape
 * the permit-list guards.
 *
 * The reading stops the moment it has a tree; every bound is enforced after it, by `guardCollectionQuery`, against the
 * permit-list the endpoint declared rather than against the shape the reader happened to build.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing
 * @throws {@link QueryNotPermitted} on anything outside the permit-list
 */
export function parseCollectionQuery<const P extends CollectionQueryPermits & { filterItem: ZodType }>(
  raw: Record<string, string | undefined>,
  permits: P,
): PermittedCollectionQuery<ReturnType<P['filterItem']['parse']>, P>;
export function parseCollectionQuery<const P extends CollectionQueryPermits = CollectionQueryPermits>(
  raw: Record<string, string | undefined>,
  permits?: P,
): PermittedCollectionQuery<unknown, P>;
export function parseCollectionQuery(
  raw: Record<string, string | undefined>,
  permits: CollectionQueryPermits = {},
): GuardedCollectionQuery<unknown> {
    const unprocessable = unprocessableQueryParams(Object.keys(raw));
    if (unprocessable.length > 0) {
        const [first] = unprocessable as [string];
        throw new QueryNotPermitted(first, `The query parameter "${first}" cannot be processed.`);
    }

    if (raw['sort'] !== undefined && (permits.sortable ?? []).length === 0) {
      throw new QueryNotPermitted('sort', 'This endpoint does not support sort.');
    }

    let filter;
    try {
        filter = parseFilterTree(raw);
    } catch (error) {
        if (error instanceof MalformedQueryParam) throw new QueryNotPermitted(error.parameter, error.message);
        throw new QueryNotPermitted('filter', 'The `filter` parameter could not be read.');
    }

    return guardCollectionQuery(
        {
          ...parsePagination(raw, permits),
          sort: parseSort(raw['sort']),
          filter,
          fields: parseFields(raw),
          include: parseInclude(raw['include']),
        },
  permits,
  );
}

/**
 * Reads the two document-shaping families off a read-one's query, refusing what the permit-list omits and filling
 * each fieldset it leaves out (see {@link guardResourceQuery}).
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing
 * @throws {@link QueryNotPermitted} on anything outside the permit-list
 */
export function parseResourceQuery<const P extends ResourceQueryPermits = ResourceQueryPermits>(
  raw: Record<string, string | undefined>,
  permits?: P,
): PermittedResourceQuery<P> {
  return guardResourceQuery({ fields: parseFields(raw), include: parseInclude(raw['include']) }, permits);
}
