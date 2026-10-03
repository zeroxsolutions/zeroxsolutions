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

  it('answers 1 for a total that is not a finite number', () => {
    const state = places.read('').state;

    expect(places.lastPage(state, Number.NaN)).toBe(1);
    expect(places.lastPage(state, Number.POSITIVE_INFINITY)).toBe(1);
    expect(places.lastPage(state, Number.NEGATIVE_INFINITY)).toBe(1);
  });

  it('answers no page past the highest one a link reads back', () => {
    const state = places.read('?size=10').state;
    const last = places.lastPage(state, 10 * 1_000_000 + 1);

    expect(places.lastPage(state, 10 * 1_000_000)).toBe(1_000_000);
    expect(last).toBe(1_000_000);
    expect(places.read(places.build(state, { page: last }).split('?')[1] ?? '').state.page).toBe(last);
  });
});
