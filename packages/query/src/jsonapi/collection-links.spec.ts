import { collectionLinks } from './collection-links.js';

describe('collectionLinks - the JSON:API spelling', () => {
  it('paginates on the `page[...]` family this spelling accepts', () => {
    expect(collectionLinks('/v1/orgs/o1/classes', { offset: 20, limit: 20 }, 45)).toEqual({
      self: '/v1/orgs/o1/classes?page%5Boffset%5D=20&page%5Blimit%5D=20',
      first: '/v1/orgs/o1/classes?page%5Boffset%5D=0&page%5Blimit%5D=20',
      prev: '/v1/orgs/o1/classes?page%5Boffset%5D=0&page%5Blimit%5D=20',
      next: '/v1/orgs/o1/classes?page%5Boffset%5D=40&page%5Blimit%5D=20',
      last: '/v1/orgs/o1/classes?page%5Boffset%5D=40&page%5Blimit%5D=20',
    });
  });

  it('carries the include into every link as the comma list this spelling reads back', () => {
    const links = collectionLinks('/v1/classes', { offset: 0, limit: 2, include: ['subject'] }, 4);

    expect(links.next).toBe('/v1/classes?page%5Boffset%5D=2&page%5Blimit%5D=2&include=subject');
  });
});
