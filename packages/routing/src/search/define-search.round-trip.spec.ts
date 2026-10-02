import { moderation, places, trip } from './define-search.testing.js';

const tripId = { tripId: 'trip_1' };

describe('read and build', () => {
  it.each(['?q=hoi+an&status=draft&sort=place&page=3&size=20', '?place=new', '?place=place_01k&region=hue'])(
    'reads back the state it built for places%s',
    (query) => {
      const { state } = places.read(query);

      expect(places.read(places.build(state).split('?')[1] ?? '').state).toEqual(state);
    },
  );

  it.each(['?type=comment,post&page=2', '?status=resolved&comment=comment_1'])(
    'reads back the state it built for moderation%s',
    (query) => {
      const { state } = moderation.read(query);

      expect(moderation.read(moderation.build(state).split('?')[1] ?? '').state).toEqual(state);
    },
  );

  it('reads back the state it built for a dynamic route with several sorts', () => {
    const { state } = trip.read(tripId, '?from=2026-10-01&open=now&price=10&sort=-added,name&q=hoi');

    expect(trip.read(tripId, trip.build(tripId, state).split('?')[1] ?? '').state).toEqual(state);
  });
});
