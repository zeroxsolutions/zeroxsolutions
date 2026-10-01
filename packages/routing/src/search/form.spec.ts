import type { SearchState } from './define-search.js';
import { places, trip } from './define-search.testing.js';

function formOf(entries: Array<[string, string]>): FormData {
  const form = new FormData();
  for (const [name, value] of entries) form.append(name, value);
  return form;
}

describe('fromForm', () => {
  it('reads only what the form holds, by the rules a link is read by, on page 1', () => {
    const form = formOf([
      ['q', '  hoi  '],
      ['status', 'draft'],
      ['sort', 'place'],
      ['page', '4'],
      ['submit', 'Filter'],
    ]);

    expect(places.fromForm(form)).toBe('/places?q=hoi&status=draft&sort=place');
  });

  it('reads the text of a multipart form and ignores its file', () => {
    const form = formOf([['q', 'hoi']]);
    form.append('photo', new Blob(['a']), 'photo.jpg');

    expect(places.fromForm(form)).toBe('/places?q=hoi');
  });

  it('builds on a dynamic route path', () => {
    expect(trip.fromForm({ tripId: 'trip_1' }, formOf([['open', 'now']]))).toBe('/trips/trip_1?open=now');
  });
});

describe('carried', () => {
  const state: SearchState<typeof places> = {
    q: 'hoi',
    status: 'draft',
    region: '',
    sort: 'place',
    page: 5,
    size: 50,
    place: 'new',
  };

  it('answers every key off its default as the URL writes it, without the page or the record', () => {
    expect(places.carried(state)).toEqual([
      ['q', 'hoi'],
      ['status', 'draft'],
      ['sort', 'place'],
      ['size', '50'],
    ]);
  });

  it('leaves out the keys the form already holds', () => {
    expect(places.carried(state, { except: ['q'] })).toEqual([
      ['status', 'draft'],
      ['sort', 'place'],
      ['size', '50'],
    ]);
  });

  it('carries the same href a link to the state names, once the form adds what it holds', () => {
    const hidden = places.carried(state, { except: ['q'] });

    expect(places.fromForm(formOf([['q', 'hoi'], ...hidden]))).toBe(places.build(state, { page: 1, place: null }));
  });
});
