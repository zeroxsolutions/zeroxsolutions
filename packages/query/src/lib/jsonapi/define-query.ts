import type { ZodType } from 'zod';
import {
  guardCollectionQuery,
  MalformedQueryParam,
  QueryNotPermitted,
  type CollectionQuerySpec,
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
 * Builds a parser for this standard's query spelling - `page[limit]`, a comma-separated `sort`, and
 * the labelled `filter` grammar - bound to a permit-list.
 *
 * **The permit-list is not this spelling's.** It is the package root's `guardCollectionQuery`, over
 * the same `CollectionQuerySpec` the `/http` spelling declares. What
 * lives here is only the reading: this grammar puts its information in the query-string KEY
 * (`filter[f0][condition][path]`), which no schema can express, so the bracket tokenizer is written
 * by hand and stops the moment it has produced a tree. Everything after that - what may be filtered,
 * sorted, selected, included, and how deep a tree may go - is decided once, elsewhere, for both
 * spellings.
 *
 * @param spec - what this endpoint permits; an omitted permit-list permits nothing
 * @throws {@link QueryNotPermitted} from the returned `parse`, on anything outside the permit-list
 */
export function defineCollectionQuery<FilterItem extends ZodType>(
  spec: CollectionQuerySpec<FilterItem> & { filterItem: FilterItem },
): CollectionQueryParser<ReturnType<FilterItem['parse']>>;
export function defineCollectionQuery(spec?: CollectionQuerySpec): CollectionQueryParser<unknown>;
export function defineCollectionQuery(spec: CollectionQuerySpec = {}): CollectionQueryParser<unknown> {
  return {
    parse(raw) {
      const unprocessable = unprocessableQueryParams(Object.keys(raw));
      if (unprocessable.length > 0) {
        // The standard makes this a MUST: an ignored parameter answers a different question from the
        // one asked, and a typo in `filter` reads as "no filter" - every row rather than none.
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
          ...parsePagination(raw, spec),
          sort: parseSort(raw['sort']),
          filter,
          fields: parseFields(raw),
          include: parseInclude(raw['include']),
        },
        spec,
      );
    },
  };
}
