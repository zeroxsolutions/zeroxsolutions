import { createDynamicRoute, createStaticRoute } from '../lib/create-route.js';
import { defineSearch } from './define-search.js';
import { numeric, record, text } from './keys.js';
import { moderation, places, trip } from './define-search.testing.js';

const tripId = { tripId: 'trip_1' };

describe('read', () => {
  it('reads every declared key, defaulting each one the URL leaves out', () => {
    expect(places.read('').state).toEqual({
      q: '',
      status: null,
      region: '',
      sort: '-updated',
      page: 1,
      size: 10,
      place: null,
    });
  });

  it('reads an unreadable value as its default rather than refusing the link', () => {
    const { state } = places.read('?status=bogus&sort=price&page=abc&size=25&place=nope');

    expect(state).toMatchObject({ status: null, sort: '-updated', page: 1, size: 10, place: null });
  });

  it('reads a page outside 1 to 1,000,000 as page 1', () => {
    expect(places.read('?page=0').state.page).toBe(1);
    expect(places.read('?page=-5').state.page).toBe(1);
    expect(places.read('?page=1000001').state.page).toBe(1);
    expect(places.read('?page=1000000').state.page).toBe(1_000_000);
  });

  it('trims text and cuts it at its declared maximum', () => {
    expect(places.read('?q=%20%20hoi%20an%20%20').state.q).toBe('hoi an');
    expect(places.read(`?q=${'a'.repeat(30)}`).state.q).toBe('a'.repeat(20));
  });

  it('merges a list across repeated keys and commas, in the order its values are declared', () => {
    expect(moderation.read('?type=comment&type=post,post,zzz').state.type).toEqual(['post', 'comment']);
  });

  it('takes the first readable value of a repeated single-value key', () => {
    expect(places.read('?status=bogus&status=draft&status=archived').state.status).toBe('draft');
  });

  it('reads empty values in a Next.js record as if the URL said nothing', () => {
    expect(places.read({ q: '', status: [], region: ['', 'hue'] }).state).toMatchObject({
      q: '',
      status: null,
      region: 'hue',
    });
  });

  it('keeps the record declared first when the URL opens two', () => {
    const { state } = moderation.read('?comment=comment_2&post=post_1');

    expect(state).toMatchObject({ post: 'post_1', comment: null });
  });

  it('reads a record word the route allows besides an id', () => {
    expect(places.read('?place=new').state.place).toBe('new');
  });

  it('reads the kinds no screen uses yet', () => {
    expect(trip.read(tripId, '?from=2026-02-03&open=now&price=12&sort=name,-added').state).toEqual({
      from: '2026-02-03',
      open: true,
      price: 12,
      sort: ['name', '-added'],
      q: '',
      page: 1,
    });
  });

  it('reads a day that does not exist, a flag in another word and a fraction where an integer is due as defaults', () => {
    expect(trip.read(tripId, '?from=2026-02-30&open=true&price=12.5').state).toMatchObject({
      from: null,
      open: false,
      price: null,
    });
  });

  it('clamps a number to the nearer bound and keeps the first place of a column sorted twice', () => {
    expect(trip.read(tripId, '?price=5000&sort=name,-name,added').state).toMatchObject({
      price: 1000,
      sort: ['name', 'added'],
    });
  });

  it('reads the record a Next.js page receives, URLSearchParams, a URL and a query string alike', () => {
    const expected = places.read('?q=hoi&status=draft').state;

    expect(places.read({ q: 'hoi', status: ['draft'], region: undefined }).state).toEqual(expected);
    expect(places.read(new URLSearchParams('q=hoi&status=draft')).state).toEqual(expected);
    expect(places.read(new URL('https://example.com/places?q=hoi&status=draft')).state).toEqual(expected);
  });

  it('reads an id the screen check throws on as no record, rather than throwing', () => {
    const throwing = (value: string): value is `item_${string}` => {
      throw new Error(`cannot check ${value}`);
    };
    const items = defineSearch(
      createStaticRoute('/items', () => '/items'),
      { item: record(throwing) },
    );

    expect(items.read('?item=item_1').state.item).toBeNull();
  });

  describe('a text key that checks its shape', () => {
    const isCode = (value: string): boolean => /^[A-Z]{2}$/.test(value);
    const countries = defineSearch(
      createStaticRoute('/countries', () => '/countries'),
      { country: text({ max: 2, is: isCode }) },
    );

    it('reads a value its check accepts as that value', () => {
      expect(countries.read('?country=VN').state.country).toBe('VN');
    });

    it('reads a value its check refuses as its default', () => {
      expect(countries.read('?country=vn').state.country).toBe('');
    });

    it('checks the value after the trim and the cut', () => {
      expect(countries.read('?country=%20VNM').state.country).toBe('VN');
    });

    it('reads a value the check throws on as its default, rather than throwing', () => {
      const throwing = (value: string): boolean => {
        throw new Error(`cannot check ${value}`);
      };
      const notes = defineSearch(
        createStaticRoute('/notes', () => '/notes'),
        { author: text({ max: 36, is: throwing }) },
      );

      expect(notes.read('?author=someone').state.author).toBe('');
    });
  });

  it('says a declared key repeated, and nothing else does', () => {
    expect(places.read('?status=draft&status=archived').repeated).toBe(true);
    expect(places.read('?status=draft&utm_source=a&utm_source=b').repeated).toBe(false);
    expect(places.read('?sort=-updated&q=%20hoi%20').repeated).toBe(false);
  });

  it('keeps the keys the route does not declare after the canonical state, in the order they arrived', () => {
    const { canonicalHref } = places.read('?utm_source=mail&status=draft&status=archived&gclid=x1&page=99');

    expect(canonicalHref).toBe('/places?status=draft&page=99&utm_source=mail&gclid=x1');
  });

  it('keeps an undeclared value with a comma and a space through the canonical href and back', () => {
    const { canonicalHref } = places.read('?utm_campaign=a,b c&q=x');

    expect(canonicalHref).toBe('/places?q=x&utm_campaign=a,b+c');
    expect(new URLSearchParams(canonicalHref.split('?')[1]).get('utm_campaign')).toBe('a,b c');
  });

  it('builds the canonical href of a dynamic route on its path', () => {
    expect(trip.read(tripId, '?open=now').canonicalHref).toBe('/trips/trip_1?open=now');
  });

  it('reads a static route whose pattern names a param, as its type says', () => {
    const pinned = defineSearch(
      createStaticRoute('/trips/:tripId', () => '/trips/trip_1'),
      { q: text({ max: 20 }) },
    );

    expect(pinned.read('?q=hoi')).toEqual({
      state: { q: 'hoi' },
      canonicalHref: '/trips/trip_1?q=hoi',
      repeated: false,
    });
  });

  it('reads a dynamic route whose builder takes its params with a default, as its type says', () => {
    const current = defineSearch(
      createDynamicRoute<{ tripId: string }>(
        '/trips/:tripId',
        ({ tripId } = { tripId: 'current' }) => `/trips/${tripId}`,
      ),
      { q: text({ max: 20 }) },
    );

    expect(current.read(tripId, '?q=hoi')).toEqual({
      state: { q: 'hoi' },
      canonicalHref: '/trips/trip_1?q=hoi',
      repeated: false,
    });
  });

  it('reads a static route whose builder declares a parameter it never takes, as its type says', () => {
    const home = defineSearch(
      createStaticRoute('/home', (locale?: string) => (locale === undefined ? '/home' : `/${locale}/home`)),
      { q: text({ max: 20 }) },
    );

    expect(home.read('?q=hoi').state).toEqual({ q: 'hoi' });
  });

  it('reads a dynamic route whose pattern names no param, as its type says', () => {
    const byQuery = defineSearch(
      createDynamicRoute<{ tripId: string }>('/trips', ({ tripId }) => `/trips?trip=${tripId}`),
      { q: text({ max: 20 }) },
    );

    expect(byQuery.read(tripId, '?q=hoi').state).toEqual({ q: 'hoi' });
  });
});

describe('a number key', () => {
  const priced = defineSearch(
    createStaticRoute('/priced', () => '/priced'),
    {
      price: numeric({ min: -1e30, max: 1e30 }),
    },
  );
  const priceOf = (value: string): number | null => priced.read(`?price=${encodeURIComponent(value)}`).state.price;

  it.each(['5', '-5', '2.5', '1e-7', '1e+21'])('reads %s, a spelling String writes', (value) => {
    expect(priceOf(value)).toBe(Number(value));
  });

  it.each([
    '0x10',
    '0b1',
    '1e3',
    '1e+5',
    '1E5',
    '007',
    '1.50',
    '-0',
    '+5',
    '.5',
    '5.',
    ' 5',
    '5 ',
    '',
    'Infinity',
    'NaN',
  ])('reads %s, a spelling String never writes, as absent', (value) => {
    expect(priceOf(value)).toBeNull();
  });

  it('reads back a value it writes in exponent form', () => {
    const { state } = priced.read('?price=1e%2B21');

    expect(priced.read(priced.build(state).split('?')[1] ?? '').state).toEqual(state);
  });
});
