import { collectionLinks } from './collection-links.js';

describe('collectionLinks - the plain-HTTP spelling', () => {
  it('paginates on the bare `offset` and `limit` params this spelling accepts', () => {
    expect(collectionLinks('/v1/orgs/o1/classes', { offset: 20, limit: 20 }, 45)).toEqual({
      self: '/v1/orgs/o1/classes?offset=20&limit=20',
      first: '/v1/orgs/o1/classes?offset=0&limit=20',
      prev: '/v1/orgs/o1/classes?offset=0&limit=20',
      next: '/v1/orgs/o1/classes?offset=40&limit=20',
      last: '/v1/orgs/o1/classes?offset=40&limit=20',
    });
  });

  it('carries the sort into every link as the JSON this spelling reads back', () => {
    const links = collectionLinks(
      '/v1/classes',
      { offset: 0, limit: 2, sort: [{ field: 'name', direction: 'asc' }] },
      4,
    );

    expect(links.next).toBe(
      `/v1/classes?offset=2&limit=2&sort=${encodeURIComponent('[{"field":"name","direction":"asc"}]')}`,
    );
  });
});
