import type { RenderableCollectionQuery } from './collection-query.js';

/** The `links` one page of a collection carries; a page that does not exist is null, never the current page. */
export interface CollectionLinks {
  self: string;
  first: string;
  prev: string | null;
  next: string | null;
  last: string;
}

/** The offsets the four navigation links address, `null` where the collection has no such page. */
export interface PageOffsets {
  first: number;
  prev: number | null;
  next: number | null;
  last: number;
}

/**
 * The offsets around one page - `first` is always 0, `last` the offset of the page holding the final row.
 *
 * `prev` steps back by `limit` from wherever the caller is, so an offset no page boundary lands on gives an
 * overlapping previous page rather than skipping the rows between. A `limit` of 0 reads as one page holding
 * the whole collection, there being no page size to divide by.
 */
export function pageOffsets(offset: number, limit: number, total: number): PageOffsets {
  if (limit <= 0) return { first: 0, prev: null, next: null, last: 0 };
  return {
    first: 0,
    prev: offset > 0 ? Math.max(0, offset - limit) : null,
    next: offset + limit < total ? offset + limit : null,
    last: total <= 0 ? 0 : Math.floor((total - 1) / limit) * limit,
  };
}

/** Renders a composed query into the flat param map one spelling sends - either subpath's `renderCollectionQuery`. */
export type CollectionQueryRenderer = (query: RenderableCollectionQuery<never>) => Record<string, string>;

/**
 * The five pagination links for one page, each the caller's own query at a different offset.
 *
 * Every other member rides along, so a link keeps the filter, sort and fieldset that produced the page. `path`
 * is written as given and is where a caller chooses between an absolute URL and the relative reference the
 * standard resolves against the document - so it carries no query string of its own.
 *
 * An absent `offset` reads as the first page and an absent `limit` as the whole collection, which is what a
 * route that paginates nothing answers.
 */
export function collectionLinksWith<Leaf>(
  render: CollectionQueryRenderer,
  path: string,
  query: RenderableCollectionQuery<Leaf>,
  total: number,
): CollectionLinks {
  const offset = query.offset ?? 0;
  const limit = query.limit ?? total;
  const at = (page: number): string => {
    const params = new URLSearchParams(render({ ...query, offset: page, limit } as RenderableCollectionQuery<never>));
    const rendered = params.toString();
    return rendered === '' ? path : `${path}?${rendered}`;
  };
  const { first, prev, next, last } = pageOffsets(offset, limit, total);
  return {
    self: at(offset),
    first: at(first),
    prev: prev === null ? null : at(prev),
    next: next === null ? null : at(next),
    last: at(last),
  };
}
