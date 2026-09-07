import { collectionLinks, pageOffsets } from './collection-links.js';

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

describe('collectionLinks', () => {
  it('varies only the offset, and renders each link on the `page` family the parser reads back', () => {
    expect(collectionLinks('/v1/classes', { offset: 3, limit: 3 }, 7)).toEqual({
      self: '/v1/classes?page%5Boffset%5D=3&page%5Blimit%5D=3',
      first: '/v1/classes?page%5Boffset%5D=0&page%5Blimit%5D=3',
      prev: '/v1/classes?page%5Boffset%5D=0&page%5Blimit%5D=3',
      next: '/v1/classes?page%5Boffset%5D=6&page%5Blimit%5D=3',
      last: '/v1/classes?page%5Boffset%5D=6&page%5Blimit%5D=3',
    });
  });

  it('leaves a page that does not exist null rather than pointing it at the current one', () => {
    const links = collectionLinks('/v1/classes', { offset: 0, limit: 20 }, 5);

    expect(links.prev).toBeNull();
    expect(links.next).toBeNull();
  });

  it('reads an absent offset as the first page and an absent limit as the whole collection', () => {
    expect(collectionLinks('/v1/classes', {}, 7)).toEqual({
      self: '/v1/classes?page%5Boffset%5D=0&page%5Blimit%5D=7',
      first: '/v1/classes?page%5Boffset%5D=0&page%5Blimit%5D=7',
      prev: null,
      next: null,
      last: '/v1/classes?page%5Boffset%5D=0&page%5Blimit%5D=7',
    });
  });

  it('carries every other member of the query into each link, so a page keeps its sort', () => {
    const query = { offset: 0, limit: 2, sort: [{ field: 'name', direction: 'asc' }] } as const;

    expect(collectionLinks('/v1/classes', query, 4).next).toBe(
      '/v1/classes?page%5Boffset%5D=2&page%5Blimit%5D=2&sort=name',
    );
  });

  it('carries an include as the comma list the parser reads back', () => {
    const links = collectionLinks('/v1/classes', { offset: 0, limit: 2, include: ['subject'] }, 4);

    expect(links.next).toBe('/v1/classes?page%5Boffset%5D=2&page%5Blimit%5D=2&include=subject');
  });
});
