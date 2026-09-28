import type { Pagination } from './collection-query.js';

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
 * `prev` steps back by `limit` from wherever the caller is, clamped to `last` so an offset past the end does not
 * point beyond the collection, and an offset no page boundary lands on gives an overlapping previous page rather
 * than skipping the rows between. A `limit` of 0 reads as one page holding the whole collection, there being no
 * page size to divide by.
 */
export function pageOffsets(offset: number, limit: number, total: number): PageOffsets {
  if (limit <= 0) return { first: 0, prev: null, next: null, last: 0 };
  const last = total <= 0 ? 0 : Math.floor((total - 1) / limit) * limit;
  return {
    first: 0,
    prev: offset > 0 ? Math.max(0, Math.min(offset - limit, last)) : null,
    next: offset + limit < total ? offset + limit : null,
    last,
  };
}

/**
 * The five pagination links for one page, each the request the client sent with only `page[offset]` changed.
 *
 * Every other parameter is copied as received and in the order received, so a link asks the same question the page
 * answered: a computed field the guard dropped and an empty `include` both stay. `page[limit]` is written as received,
 * or left out where the request had none, while `page` holds the limit the read used, clamp included, so the offsets
 * step by the page actually served. `path` carries no query string of its own.
 */
export function collectionLinks(
  path: string,
  received: Readonly<Record<string, string | undefined>>,
  page: Pagination,
  total: number,
): CollectionLinks {
  const sent = Object.entries(received).filter((entry): entry is [string, string] => entry[1] !== undefined);
  const hadOffset = sent.some(([name]) => name === 'page[offset]');
  const at = (offset: number): string => {
    const params = new URLSearchParams();
    for (const [name, value] of sent) params.append(name, name === 'page[offset]' ? String(offset) : value);
    if (!hadOffset && offset !== 0) params.append('page[offset]', String(offset));
    const rendered = params.toString();
    return rendered === '' ? path : `${path}?${rendered}`;
  };
  const { first, prev, next, last } = pageOffsets(page.offset, page.limit, total);
  return {
    self: at(page.offset),
    first: at(first),
    prev: prev === null ? null : at(prev),
    next: next === null ? null : at(next),
    last: at(last),
  };
}
