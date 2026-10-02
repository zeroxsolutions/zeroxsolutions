import { places, trip } from './define-search.testing.js';

describe('lastPage', () => {
  it('answers the last page a total fills at the chosen size', () => {
    const state = places.read('?size=20').state;

    expect(places.lastPage(state, 0)).toBe(1);
    expect(places.lastPage(state, 20)).toBe(1);
    expect(places.lastPage(state, 21)).toBe(2);
  });

  it('uses the fixed size of a route that offers no choice', () => {
    expect(trip.lastPage(trip.read({ tripId: 'trip_1' }, '').state, 41)).toBe(3);
  });
});
