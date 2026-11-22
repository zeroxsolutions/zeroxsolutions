import { collectionLinks, pageOffsetOf, pageOffsets } from './collection-links.js';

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

  describe('narrowed to the families a caller names', () => {
    const received = {
      'filter[email]': 'a@example.com',
      'filter[f0][condition][path]': 'phone',
      'filter[f0][condition][value]': '0900000000',
      sort: 'name',
      'fields[classes]': 'name',
      include: '',
      'page[offset]': '3',
      'page[limit]': '3',
    };

    it('writes only the page family where that is the one named, walking by the offset as before', () => {
      expect(collectionLinks('/v1/classes', received, { offset: 3, limit: 3 }, 7, { families: ['page'] })).toEqual({
        self: u('page[offset]=3&page[limit]=3'),
        first: u('page[offset]=0&page[limit]=3'),
        prev: u('page[offset]=0&page[limit]=3'),
        next: u('page[offset]=6&page[limit]=3'),
        last: u('page[offset]=6&page[limit]=3'),
      });
    });

    it('keeps every parameter of a named family, positional filter labels included, in the order received', () => {
      const links = collectionLinks('/v1/classes', received, { offset: 3, limit: 3 }, 7, {
        families: ['filter', 'page'],
      });
      expect(links.next).toBe(
        u(
          'filter[email]=a%40example.com&filter[f0][condition][path]=phone&filter[f0][condition][value]=0900000000' +
            '&page[offset]=6&page[limit]=3',
        ),
      );
    });

    it('still writes page[offset] where page is not named, and leaves page[limit] out', () => {
      const links = collectionLinks('/v1/classes', received, { offset: 3, limit: 3 }, 7, { families: ['sort'] });
      expect(links.next).toBe(u('sort=name&page[offset]=6'));
    });

    it('leaves out a parameter whose name only starts with a named family', () => {
      const links = collectionLinks('/v1/classes', { sortx: 'a', sort: 'name' }, { offset: 0, limit: 1 }, 2, {
        families: ['sort'],
      });
      expect(links.next).toBe(u('sort=name&page[offset]=1'));
    });

    it('copies every received parameter where the options name no families, as with no options at all', () => {
      const page = { offset: 3, limit: 3 };
      expect(collectionLinks('/v1/classes', received, page, 7, {})).toEqual(
        collectionLinks('/v1/classes', received, page, 7),
      );
    });
  });
});

describe('pageOffsetOf', () => {
  it('reads back the offset collectionLinks wrote into next, prev and last', () => {
    const links = collectionLinks('/v1/classes', { 'page[offset]': '20' }, { offset: 20, limit: 20 }, 45);
    const offsets = pageOffsets(20, 20, 45);

    expect(pageOffsetOf(links.next)).toBe(offsets.next);
    expect(pageOffsetOf(links.prev)).toBe(offsets.prev);
    expect(pageOffsetOf(links.last)).toBe(offsets.last);
  });

  it('reads a path with no origin as it reads an absolute URL with the same query', () => {
    expect(pageOffsetOf('/v1/classes?page%5Boffset%5D=40')).toBe(40);
    expect(pageOffsetOf('https://app.example/v1/classes?page%5Boffset%5D=40')).toBe(40);
  });

  it('finds the offset among other parameters before and after it', () => {
    expect(pageOffsetOf('/v1/classes?filter%5Bname%5D=a&page%5Boffset%5D=60&page%5Blimit%5D=20')).toBe(60);
  });

  it('answers undefined for a null link, which is a page the collection does not have', () => {
    expect(pageOffsetOf(null)).toBeUndefined();
  });

  it('answers undefined for a link that names no offset, rather than sending a caller back to the first page', () => {
    expect(pageOffsetOf('/v1/classes?page%5Blimit%5D=20')).toBeUndefined();
  });

  it('answers undefined for a link the URL parser refuses, rather than throwing', () => {
    expect(pageOffsetOf('http://[/v1/classes?page%5Boffset%5D=20')).toBeUndefined();
  });

  it.each(['', '-1', '1.5', '1e3', 'abc', '9007199254740992'])(
    'answers undefined for page[offset]=%s, which is no non-negative safe integer',
    (value) => {
      expect(pageOffsetOf(`/v1/classes?page%5Boffset%5D=${value}`)).toBeUndefined();
    },
  );
});
