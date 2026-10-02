import { collectionQuery } from '@zeroxsolutions/query';
import { createStaticRoute } from '../lib/create-route.js';
import { bindQuery } from './bind-query.js';
import { moderationQueryPermits, placeQueryPermits, tripStopQueryPermits } from './bind-query.testing.js';
import { defineSearch } from './define-search.js';
import { moderation, places, trip } from './define-search.testing.js';
import { sortOf, text } from './keys.js';

const tripId = { tripId: 'trip_1' };

const placeQuery = bindQuery<typeof placeQueryPermits>()(places, {
  filter: { q: ['name', 'contains'], status: ['status', 'equals'], region: ['province', 'contains'] },
  sort: { place: 'name', region: 'province', status: 'status', updated: 'updatedAt' },
  fields: { places: ['name', 'status'] },
  include: ['region'],
});

const queueQuery = bindQuery<typeof moderationQueryPermits>()(moderation, {
  filter: { status: ['status', 'equals'], type: ['kind', 'in'] },
});

const stopQuery = bindQuery<typeof tripStopQueryPermits>()(trip, {
  filter: {
    from: ['visitDate', 'equals'],
    open: ['openNow', 'equals'],
    price: ['entryCost', 'lte'],
    q: ['name', 'contains'],
  },
  sort: { name: 'name', added: 'createdAt' },
});

describe('toQuery', () => {
  it('leaves out every key that holds nothing and still sends the order, the window and the document', () => {
    expect(placeQuery.toQuery(places.read('').state)).toEqual({
      sort: [{ field: 'updatedAt', direction: 'desc' }],
      offset: 0,
      limit: 10,
      fields: { places: ['name', 'status'] },
      include: ['region'],
    });
  });

  it('sends one condition per key that holds a value, in the order the map names them', () => {
    const { state } = places.read('?region=hue&q=hoi%20an&status=draft');

    expect(placeQuery.toQuery(state).filter).toEqual([
      { field: 'name', operator: 'contains', value: 'hoi an' },
      { field: 'status', operator: 'equals', value: 'draft' },
      { field: 'province', operator: 'contains', value: 'hue' },
    ]);
  });

  it('sends a value equal to its default, which still narrows the read', () => {
    expect(queueQuery.toQuery(moderation.read('').state).filter).toEqual([
      { field: 'status', operator: 'equals', value: 'open' },
    ]);
  });

  it('sends a list as one in, and leaves out an empty one', () => {
    expect(queueQuery.toQuery(moderation.read('?type=comment').state).filter).toEqual([
      { field: 'status', operator: 'equals', value: 'open' },
      { field: 'kind', operator: 'in', value: ['comment'] },
    ]);
  });

  it('sends a flag as true when it is on and leaves it out when it is off', () => {
    expect(stopQuery.toQuery(trip.read(tripId, '?open=now').state).filter).toEqual([
      { field: 'openNow', operator: 'equals', value: true },
    ]);
    expect(stopQuery.toQuery(trip.read(tripId, '').state).filter).toBeUndefined();
  });

  it('sends a number of 0 and a day as they read', () => {
    expect(stopQuery.toQuery(trip.read(tripId, '?price=0&from=2026-10-02').state).filter).toEqual([
      { field: 'visitDate', operator: 'equals', value: '2026-10-02' },
      { field: 'entryCost', operator: 'lte', value: 0 },
    ]);
  });

  it('appends the conditions where answers after the mapped ones', () => {
    const typed = bindQuery<typeof placeQueryPermits>()(places, {
      filter: { status: ['status', 'equals'] },
      where: (state) => (state.q === '' ? [] : [{ field: 'name', operator: 'equals', value: state.q }]),
    });

    expect(typed.toQuery(places.read('?q=hue&status=draft').state).filter).toEqual([
      { field: 'status', operator: 'equals', value: 'draft' },
      { field: 'name', operator: 'equals', value: 'hue' },
    ]);
    expect(typed.toQuery(places.read('?q=hue').state).filter).toEqual([
      { field: 'name', operator: 'equals', value: 'hue' },
    ]);
  });

  it('turns each sort word into its field, descending where a - leads it, in the order the key holds them', () => {
    expect(placeQuery.toQuery(places.read('?sort=place').state).sort).toEqual([{ field: 'name', direction: 'asc' }]);
    expect(stopQuery.toQuery(trip.read(tripId, '?sort=-added,name').state).sort).toEqual([
      { field: 'createdAt', direction: 'desc' },
      { field: 'name', direction: 'asc' },
    ]);
    expect(stopQuery.toQuery(trip.read(tripId, '').state).sort).toBeUndefined();
  });

  it('sends no order for an empty sort list', () => {
    const listed = defineSearch(
      createStaticRoute('/listed', () => '/listed'),
      { sort: sortOf(['name', 'added'], { several: true, default: [] }) },
    );
    const listedQuery = bindQuery<typeof tripStopQueryPermits>()(listed, {
      sort: { name: 'name', added: 'createdAt' },
    });

    expect(listedQuery.toQuery(listed.read('').state)).toEqual({});
  });

  it('sends no order where the map declares none, even though the route has a sort key', () => {
    const unsorted = bindQuery<typeof placeQueryPermits>()(places, {});

    expect(unsorted.toQuery(places.read('?sort=place').state)).toEqual({ offset: 0, limit: 10 });
  });

  it('turns the page and size into an offset and a limit, with the fixed size of a route that offers none', () => {
    expect(placeQuery.toQuery(places.read('?page=3&size=20').state)).toMatchObject({ offset: 40, limit: 20 });
    expect(stopQuery.toQuery(trip.read(tripId, '?page=2').state)).toMatchObject({ offset: 20, limit: 20 });
  });

  it('sends no window for a route without paging', () => {
    const notes = defineSearch(
      createStaticRoute('/notes', () => '/notes'),
      { q: text({ max: 20 }) },
    );
    const noteQuery = bindQuery<typeof placeQueryPermits>()(notes, { filter: { q: ['name', 'contains'] } });

    expect(noteQuery.toQuery(notes.read('?q=hue').state)).toEqual({
      filter: [{ field: 'name', operator: 'contains', value: 'hue' }],
    });
  });

  it('is rendered by the query package to the parameters the gateway reads', () => {
    const { state } = places.read('?q=hoi&status=draft&sort=place&page=3&size=20');

    expect(collectionQuery<typeof placeQueryPermits>(placeQuery.toQuery(state))).toEqual({
      'page[offset]': '40',
      'page[limit]': '20',
      sort: 'name',
      'filter[f0][condition][path]': 'name',
      'filter[f0][condition][operator]': 'contains',
      'filter[f0][condition][value]': 'hoi',
      'filter[status]': 'draft',
      'fields[places]': 'name,status',
      include: 'region',
    });
  });

  it('is rendered by the query package with a list as one comma list', () => {
    const { state } = moderation.read('?type=post,comment');

    expect(collectionQuery<typeof moderationQueryPermits>(queueQuery.toQuery(state))).toEqual({
      'filter[status]': 'open',
      'filter[kind]': 'post,comment',
      'page[offset]': '0',
      'page[limit]': '10',
    });
  });
});

describe('a filter map built as a variable', () => {
  it('sends no condition for a name the route does not declare', () => {
    const widened = { q: ['name', 'contains'], bogus: ['name', 'equals'] };
    const bound = bindQuery<typeof placeQueryPermits>()(places, { filter: widened as never });

    expect(bound.toQuery(places.read('?q=hoi').state).filter).toEqual([
      { field: 'name', operator: 'contains', value: 'hoi' },
    ]);
  });
});

describe('bindQuery', () => {
  it('throws where a size the route offers exceeds a maxLimit passed to it', () => {
    expect(() => bindQuery<{ readonly maxLimit: number }>()(places, { maxLimit: 20 })).toThrow(
      new RangeError('sizes 50 exceed maxLimit 20'),
    );
    expect(() => bindQuery<{ readonly maxLimit: number }>()(trip, { maxLimit: 10 })).toThrow(
      new RangeError('sizes 20 exceed maxLimit 10'),
    );
  });

  it('accepts sizes that fit a maxLimit passed to it', () => {
    expect(() => bindQuery<{ readonly maxLimit: number }>()(places, { maxLimit: 50 })).not.toThrow();
  });
});
