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

  it('clamps prev to the last page from an offset past the end', () => {
    expect(pageOffsets(40, 10, 25).prev).toBe(20);
  });
});

describe('collectionLinks', () => {
  const u = (query: string): string => `/v1/classes?${query.replaceAll('[', '%5B').replaceAll(']', '%5D')}`;

  it('repeats the request as sent, with only the offset changed', () => {
    const received = {
      'filter[name]': 'a',
      'fields[classes]': 'name,roster',
      'page[offset]': '3',
      'page[limit]': '3',
      include: '',
    };
    expect(collectionLinks('/v1/classes', received, { offset: 3, limit: 3 }, 7)).toEqual({
      self: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=3&page[limit]=3&include='),
      first: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=0&page[limit]=3&include='),
      prev: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=0&page[limit]=3&include='),
      next: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=6&page[limit]=3&include='),
      last: u('filter[name]=a&fields[classes]=name%2Croster&page[offset]=6&page[limit]=3&include='),
    });
  });

  it('writes no page[limit] where the request carried none, and walks by the limit used', () => {
    const links = collectionLinks('/v1/classes', {}, { offset: 0, limit: 20 }, 45);
    expect(links.self).toBe('/v1/classes');
    expect(links.next).toBe(u('page[offset]=20'));
    expect(links.last).toBe(u('page[offset]=40'));
  });

  it('writes the limit as received while walking by the clamped one', () => {
    const links = collectionLinks('/v1/classes', { 'page[limit]': '500' }, { offset: 0, limit: 100 }, 250);
    expect(links.next).toBe(u('page[limit]=500&page[offset]=100'));
  });

  it('writes no page[limit]=0 into self for an empty collection', () => {
    expect(collectionLinks('/v1/classes', {}, { offset: 0, limit: 20 }, 0).self).toBe('/v1/classes');
  });

  it('keeps a computed field name the guard dropped, because the client sent it', () => {
    const links = collectionLinks('/v1/classes', { 'fields[classes]': 'name,rosterSize' }, { offset: 0, limit: 1 }, 2);
    expect(links.next).toContain('rosterSize');
  });
});
