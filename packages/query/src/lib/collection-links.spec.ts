import { collectionLinksWith, pageOffsets } from './collection-links.js';
import type { RenderableCollectionQuery } from './collection-query.js';

describe('pageOffsets', () => {
  it('names the four pages around a middle page', () => {
    expect(pageOffsets(3, 3, 7)).toEqual({ first: 0, prev: 0, next: 6, last: 6 });
  });

  it('answers no previous page on the first', () => {
    expect(pageOffsets(0, 3, 7)).toEqual({ first: 0, prev: null, next: 3, last: 6 });
  });

  it('answers no next page on the last, whose offset the total leaves partly filled', () => {
    expect(pageOffsets(6, 3, 7)).toEqual({ first: 0, prev: 3, next: null, last: 6 });
  });

  it('answers no next page where the page holds the whole collection', () => {
    expect(pageOffsets(0, 3, 3)).toEqual({ first: 0, prev: null, next: null, last: 0 });
  });

  it('points every link at the first page for an empty collection', () => {
    expect(pageOffsets(0, 20, 0)).toEqual({ first: 0, prev: null, next: null, last: 0 });
  });

  it('steps back by one page from an offset no page boundary lands on', () => {
    expect(pageOffsets(5, 3, 7)).toEqual({ first: 0, prev: 2, next: null, last: 6 });
  });

  it('reads a limit of zero as one page holding everything, rather than dividing by it', () => {
    expect(pageOffsets(0, 0, 7)).toEqual({ first: 0, prev: null, next: null, last: 0 });
  });
});

describe('collectionLinksWith', () => {
  const render = (query: { offset?: number; limit?: number }): Record<string, string> => ({
    ...(query.offset === undefined ? {} : { offset: String(query.offset) }),
    ...(query.limit === undefined ? {} : { limit: String(query.limit) }),
  });

  it('renders each link through the spelling it was given, varying only the offset', () => {
    expect(collectionLinksWith(render, '/v1/classes', { offset: 3, limit: 3 }, 7)).toEqual({
      self: '/v1/classes?offset=3&limit=3',
      first: '/v1/classes?offset=0&limit=3',
      prev: '/v1/classes?offset=0&limit=3',
      next: '/v1/classes?offset=6&limit=3',
      last: '/v1/classes?offset=6&limit=3',
    });
  });

  it('leaves a page that does not exist null rather than pointing it at the current one', () => {
    const links = collectionLinksWith(render, '/v1/classes', { offset: 0, limit: 20 }, 5);

    expect(links.prev).toBeNull();
    expect(links.next).toBeNull();
  });

  it('reads an absent offset as the first page and an absent limit as the whole collection', () => {
    expect(collectionLinksWith(render, '/v1/classes', {}, 7)).toEqual({
      self: '/v1/classes?offset=0&limit=7',
      first: '/v1/classes?offset=0&limit=7',
      prev: null,
      next: null,
      last: '/v1/classes?offset=0&limit=7',
    });
  });

  it('carries every other member of the query into each link, so a page keeps its sort', () => {
    const sorted = (query: RenderableCollectionQuery<never>): Record<string, string> => ({
      offset: String(query.offset ?? 0),
      ...(query.sort?.length ? { sort: query.sort.map(({ field }) => field).join(',') } : {}),
    });
    const query = { offset: 0, limit: 2, sort: [{ field: 'name', direction: 'asc' }] } as const;

    expect(collectionLinksWith(sorted, '/v1/classes', query, 4).next).toBe('/v1/classes?offset=2&sort=name');
  });
});
