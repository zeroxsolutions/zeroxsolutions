import type { ZodType } from 'zod';
import {
  guardCollectionQuery,
  MalformedQueryParam,
  QueryNotPermitted,
  type CollectionQueryPermits,
  type GuardedCollectionQuery,
} from '../../index.js';
import { parseFields } from './fields.js';
import { parseFilterTree } from './filter.js';
import { parseInclude } from './include.js';
import { parsePagination } from './pagination.js';
import { unprocessableQueryParams } from './query-params.js';
import { parseSort } from './sort.js';

/** Parses a raw query-string map in this standard's spelling, refusing what the permit-list omits. */
export interface CollectionQueryParser<FilterItem> {
  parse(raw: Record<string, string | undefined>): GuardedCollectionQuery<FilterItem>;
}

/**
 * Builds a parser for this standard's query spelling - `page[limit]`, a comma-separated `sort`, and the labelled
 * `filter` grammar - bound to a permit-list.
 *
 * The permit-list is not this spelling's: it is the root's `guardCollectionQuery`, over the same
 * `CollectionQueryPermits` the `/http` spelling declares. What lives here is only the reading, and it stops the moment
 * it has produced a tree.
 *
 * @param permits - what this endpoint permits; an omitted permit-list permits nothing
 * @throws {@link QueryNotPermitted} from the returned `parse`, on anything outside the permit-list
 */
export function collectionQueryParser<FilterItem extends ZodType>(
  permits: CollectionQueryPermits<FilterItem> & { filterItem: FilterItem },
): CollectionQueryParser<ReturnType<FilterItem['parse']>>;
export function collectionQueryParser(permits?: CollectionQueryPermits): CollectionQueryParser<unknown>;
export function collectionQueryParser(permits: CollectionQueryPermits = {}): CollectionQueryParser<unknown> {
  return {
    parse(raw): GuardedCollectionQuery<unknown> {
      const unprocessable = unprocessableQueryParams(Object.keys(raw));
      if (unprocessable.length > 0) {
        const [first] = unprocessable as [string];
        throw new QueryNotPermitted(first, `The query parameter "${first}" cannot be processed.`);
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
    },
  };
}
