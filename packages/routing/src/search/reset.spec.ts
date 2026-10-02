import type { SearchState } from './define-search.js';
import { moderation, places, trip } from './define-search.testing.js';

const filtered: SearchState<typeof places> = {
  q: 'hoi',
  status: 'draft',
  region: 'hue',
  sort: 'place',
  page: 5,
  size: 50,
  place: 'new',
};

describe('reset', () => {
  it('clears every filter, keeps every view key, closes the record and goes to page 1', () => {
    expect(places.reset(filtered)).toBe('/places?sort=place&size=50');
  });

  it('keeps a text key declared as a view', () => {
    const state = trip.read({ tripId: 'trip_1' }, '?q=hoi&open=now&page=3').state;

    expect(trip.reset({ tripId: 'trip_1' }, state)).toBe('/trips/trip_1?q=hoi');
  });
});

describe('isFiltered', () => {
  it('answers whether any filter differs from its default', () => {
    expect(places.isFiltered(filtered)).toBe(true);
    expect(places.isFiltered(places.read('?sort=place&size=50&page=2&place=new').state)).toBe(false);
    expect(moderation.isFiltered(moderation.read('?status=appealed').state)).toBe(true);
  });
});
