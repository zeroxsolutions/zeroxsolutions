import { moderation, places, trip } from './define-search.testing.js';

describe('the marks bindQuery reads', () => {
  it('carries the declarations a route was defined with', () => {
    expect(Object.keys(places.keys)).toEqual(['q', 'status', 'region', 'sort', 'page', 'size', 'place']);
  });

  it('marks the key sortOf declares, single or several', () => {
    expect(places.keys.sort.sorting).toBe(true);
    expect(trip.keys.sort.sorting).toBe(true);
    expect(places.keys.status.sorting).toBeUndefined();
  });

  it('carries the sizes a size key offers', () => {
    expect(moderation.keys.size.paging).toEqual({ part: 'size', sizes: [10, 20, 50] });
  });
});
