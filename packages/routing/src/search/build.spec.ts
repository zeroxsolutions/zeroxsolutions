import { createDynamicRoute, createStaticRoute } from '../lib/create-route.js';
import { defineSearch } from './define-search.js';
import { text } from './keys.js';
import { COMMENT_ID, moderation, PLACE_ID, places, trip } from './define-search.testing.js';
import type { SearchState } from './define-search.js';

const listed: SearchState<typeof places> = {
  q: 'hoi',
  status: null,
  region: '',
  sort: 'place',
  page: 5,
  size: 50,
  place: null,
};

describe('build', () => {
  it('answers the bare path with no state', () => {
    expect(places.build()).toBe('/places');
    expect(trip.build({ tripId: 'trip_1' })).toBe('/trips/trip_1');
  });

  it('writes declared keys in declaration order and leaves every default out', () => {
    expect(places.build(listed)).toBe('/places?q=hoi&sort=place&page=5&size=50');
    expect(places.build(places.read('').state)).toBe('/places');
  });

  it('writes only declared keys from a state that carries more', () => {
    expect(places.build({ ...listed, extra: 'kept from an older screen' } as typeof listed)).toBe(places.build(listed));
  });

  it('writes several values as one key with a raw comma, and a space as +', () => {
    const queue = moderation.read('').state;

    expect(moderation.build(queue, { type: ['post', 'comment'] })).toBe('/moderation?type=post,comment');
    expect(places.build(listed, { q: 'hoi an' })).toBe('/places?q=hoi+an&sort=place&size=50');
  });

  it('takes a key out of the URL when a change empties its list', () => {
    expect(moderation.build(moderation.read('?type=post').state, { type: [] })).toBe('/moderation');
  });

  it('goes to page 1 when a filter or view value changes, and keeps the page when none does', () => {
    expect(places.build(listed, { status: 'draft' })).toBe('/places?q=hoi&status=draft&sort=place&size=50');
    expect(places.build(listed, { size: 20 })).toBe('/places?q=hoi&sort=place&size=20');
    expect(places.build(listed, { sort: 'place' })).toBe('/places?q=hoi&sort=place&page=5&size=50');
  });

  it('takes a page the changes name over the reset', () => {
    expect(places.build(listed, { status: 'draft', page: 3 })).toBe(
      '/places?q=hoi&status=draft&sort=place&page=3&size=50',
    );
  });

  it('keeps the page when a record opens or closes', () => {
    const open = places.build(listed, { place: PLACE_ID });

    expect(open).toBe('/places?q=hoi&sort=place&page=5&size=50&place=place_01k');
    expect(places.build({ ...listed, place: 'new' }, { place: null })).toBe('/places?q=hoi&sort=place&page=5&size=50');
  });

  it('closes every other record when one opens', () => {
    const reading = moderation.read('?post=post_1').state;

    expect(moderation.build(reading, { comment: COMMENT_ID })).toBe('/moderation?comment=comment_1');
  });

  it('holds a change to the rules a pasted link is read by', () => {
    expect(places.build(listed, { q: '  hue  ', page: 0 })).toBe('/places?q=hue&sort=place&size=50');
    expect(moderation.build(moderation.read('').state, { type: ['comment', 'post', 'post'] })).toBe(
      '/moderation?type=post,comment',
    );
  });

  it('puts a key back to its default when the change is null', () => {
    expect(places.build({ ...listed, status: 'draft' }, { status: null })).toBe('/places?q=hoi&sort=place&size=50');
  });

  it('turns a flag off and resets the page its change really moved', () => {
    const state = trip.read({ tripId: 'trip_1' }, '?open=now&page=3').state;

    expect(trip.build({ tripId: 'trip_1' }, state, { open: false })).toBe('/trips/trip_1');
  });

  it('reads a change set to undefined as no change', () => {
    expect(places.build(listed, { q: undefined, status: 'draft', page: undefined })).toBe(
      places.build(listed, { status: 'draft' }),
    );
  });

  it('builds on a dynamic route path', () => {
    const state = trip.read({ tripId: 'trip_1' }, '').state;

    expect(trip.build({ tripId: 'trip_1' }, state, { open: true, from: '2026-10-01' })).toBe(
      '/trips/trip_1?from=2026-10-01&open=now',
    );
  });
});

describe('build on a route whose pattern and build disagree', () => {
  it('builds a static route whose pattern names a param from its state', () => {
    const pinned = defineSearch(
      createStaticRoute('/trips/:tripId', () => '/trips/trip_1'),
      { q: text({ max: 20 }) },
    );

    expect(pinned.build({ q: 'hoi' })).toBe('/trips/trip_1?q=hoi');
  });

  it('builds a dynamic route whose pattern names no param from its params and state', () => {
    const byQuery = defineSearch(
      createDynamicRoute<{ tripId: string }>('/trips', ({ tripId }) => `/trips?trip=${tripId}`),
      { q: text({ max: 20 }) },
    );
    const [path, query] = byQuery.build({ tripId: 'trip_1' }, { q: 'hoi' }).split('?');

    expect(path).toBe('/trips');
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ trip: 'trip_1', q: 'hoi' });
  });
});
