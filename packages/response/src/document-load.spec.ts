import { z } from 'zod';
import { toMany, toOne, type RelationshipLoader } from './relationship.js';
import { jsonApiResource } from './resource.js';
import type { Row } from './serialize.js';

/** What a trip document's loaders are given: the catalogue reader built for THIS request. */
interface TripContext {
  readonly places: PlaceReader;
}

/** The half of the catalogue client a trip document reaches. */
interface PlaceReader {
  byIds(ids: readonly string[]): Promise<readonly Row[]>;
}

/** A places reader that answers from a fixed set and records what each call asked for. */
interface RecordingPlaceReader extends PlaceReader {
  readonly calls: readonly string[][];
}

function placeReader(...rows: Row[]): RecordingPlaceReader {
  const calls: string[][] = [];
  return {
    calls,
    byIds(ids: readonly string[]): Promise<readonly Row[]> {
      calls.push([...ids]);
      return Promise.resolve(rows.filter((row) => ids.includes(row.id as string)));
    },
  };
}

const HOI_AN = { id: 'pl_1', name: 'Hoi An', province: 'Quang Nam' };
const SA_PA = { id: 'pl_2', name: 'Sa Pa', province: 'Lao Cai' };
const PLACES = [HOI_AN, SA_PA];

const places = jsonApiResource('places', z.object({ name: z.string(), province: z.string() }));

const trips = jsonApiResource('trips', z.object({ title: z.string() }), {
  relationships: {
    place: toOne(
      () => places,
      (row) => row.placeId,
      {
        load: (ids, context: TripContext) => context.places.byIds(ids),
      },
    ),
  },
});

const guides = jsonApiResource('guides', z.object({ name: z.string() }), {
  relationships: {
    places: toMany(
      () => places,
      (row) => row.placeIds,
      {
        load: (ids, context: TripContext) => context.places.byIds(ids),
      },
    ),
  },
});

const days = jsonApiResource('days', z.object({ date: z.string() }), {
  relationships: {
    place: toOne(
      () => places,
      (row) => row.placeId,
      {
        load: (ids, context: TripContext) => context.places.byIds(ids),
      },
    ),
  },
});

const itineraries = jsonApiResource('itineraries', z.object({ title: z.string() }), {
  relationships: {
    days: toMany(
      () => days,
      (row) => row.days,
    ),
  },
});

const trip = (id: string, placeId: string): Row => ({ id, title: 'Central coast', placeId });

/** The document as a client receives it - ts-japi hands back instances, so a structural assertion encodes first. */
const wire = (doc: unknown): Record<string, unknown> => JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;

const linkageOf = (doc: unknown, name: string): unknown =>
  (wire(doc).data as { relationships: Record<string, { data: unknown }> }).relationships[name]?.data;

const includedOf = (doc: unknown): { type: string; id: string }[] =>
  (wire(doc).included ?? []) as { type: string; id: string }[];

describe('a relationship whose rows another service holds', () => {
  it('asks its loader for nothing when the request includes no relationship', async () => {
    const reader = placeReader(...PLACES);

    await trips.serializeMany([trip('tr_1', 'pl_1')], {}, {}, { places: reader });

    expect(reader.calls).toEqual([]);
  });

  it('asks its loader for nothing when the request includes another relationship', async () => {
    const reader = placeReader(...PLACES);

    await itineraries.serialize(
      { id: 'it_1', title: 'North', days: [] },
      { include: ['days'] },
      {
        places: reader,
      },
    );

    expect(reader.calls).toEqual([]);
  });

  it('publishes the identifier its parent row carries without asking the loader', async () => {
    // The foreign key is on the row, so an unincluded relationship still says which place it points at.
    const doc = await trips.serialize(trip('tr_1', 'pl_1'), {}, { places: placeReader(...PLACES) });

    expect(linkageOf(doc, 'place')).toEqual({ type: 'places', id: 'pl_1' });
  });

  it('asks for the whole page in one call, with each id once', async () => {
    const reader = placeReader(...PLACES);
    const page = Array.from({ length: 50 }, (_, index) => trip(`tr_${index}`, index % 2 === 0 ? 'pl_1' : 'pl_2'));

    await trips.serializeMany(page, {}, { include: ['place'] }, { places: reader });

    expect(reader.calls.length).toBe(1);
    expect([...(reader.calls[0] ?? [])].sort()).toEqual(['pl_1', 'pl_2']);
  });

  it('includes each loaded row once, whatever the page repeats', async () => {
    const doc = await trips.serializeMany(
      [trip('tr_1', 'pl_1'), trip('tr_2', 'pl_1'), trip('tr_3', 'pl_2')],
      {},
      { include: ['place'] },
      { places: placeReader(...PLACES) },
    );

    expect(includedOf(doc)).toEqual([
      { type: 'places', id: 'pl_1', attributes: { name: 'Hoi An', province: 'Quang Nam' }, relationships: {} },
      { type: 'places', id: 'pl_2', attributes: { name: 'Sa Pa', province: 'Lao Cai' }, relationships: {} },
    ]);
  });

  it('keeps the identifier of a child the loader did not answer', async () => {
    // The row this caller may not see is the other service's answer; the key the trip carries is still a fact.
    const doc = await trips.serialize(
      trip('tr_1', 'pl_9'),
      { include: ['place'] },
      {
        places: placeReader(...PLACES),
      },
    );

    expect(linkageOf(doc, 'place')).toEqual({ type: 'places', id: 'pl_9' });
  });

  it('includes no resource for a child the loader did not answer', async () => {
    const doc = await trips.serializeMany(
      [trip('tr_1', 'pl_1'), trip('tr_2', 'pl_9')],
      {},
      { include: ['place'] },
      { places: placeReader(...PLACES) },
    );

    expect(includedOf(doc).map((resource) => resource.id)).toEqual(['pl_1']);
    expect(trips.collectionDocument.safeParse(doc).success).toBe(true);
  });

  it('publishes no relationship where the row carries no key', async () => {
    const doc = await trips.serialize(
      { id: 'tr_1', title: 'Central coast', placeId: null },
      { include: ['place'] },
      {
        places: placeReader(...PLACES),
      },
    );

    expect(linkageOf(doc, 'place')).toBeNull();
  });

  it('lets a loader that throws out of the document', async () => {
    // The loader is the route's own call upstream, so its failure is the route's to map, not this package's to swallow.
    const failing: PlaceReader = { byIds: () => Promise.reject(new Error('catalogue unreachable')) };

    await expect(
      trips.serializeMany([trip('tr_1', 'pl_1')], {}, { include: ['place'] }, { places: failing }),
    ).rejects.toThrow('catalogue unreachable');
  });

  it('narrows a loaded resource by the fieldset asked for ITS type', async () => {
    const doc = await trips.serialize(
      trip('tr_1', 'pl_1'),
      { fields: { trips: ['place'], places: ['name'] }, include: ['place'] },
      { places: placeReader(...PLACES) },
    );

    expect(wire(doc).included).toEqual([
      { type: 'places', id: 'pl_1', attributes: { name: 'Hoi An' }, relationships: {} },
    ]);
  });

  it('asks once for every id a to-many relationship carries across the page', async () => {
    const reader = placeReader(...PLACES);

    const doc = await guides.serializeMany(
      [
        { id: 'gu_1', name: 'Mai', placeIds: ['pl_1', 'pl_2'] },
        { id: 'gu_2', name: 'Linh', placeIds: ['pl_2'] },
      ],
      {},
      { include: ['places'] },
      { places: reader },
    );

    expect(reader.calls.length).toBe(1);
    expect([...(reader.calls[0] ?? [])].sort()).toEqual(['pl_1', 'pl_2']);
    expect(includedOf(doc).map((resource) => resource.id)).toEqual(['pl_1', 'pl_2']);
  });

  it('loads a relationship one level down from the rows the row above carried', async () => {
    const reader = placeReader(...PLACES);

    const doc = await itineraries.serialize(
      {
        id: 'it_1',
        title: 'North',
        days: [
          { id: 'da_1', date: '2026-03-01', placeId: 'pl_1' },
          { id: 'da_2', date: '2026-03-02', placeId: 'pl_2' },
        ],
      },
      { include: ['days', 'days.place'] },
      { places: reader },
    );

    expect(reader.calls.length).toBe(1);
    expect([...(reader.calls[0] ?? [])].sort()).toEqual(['pl_1', 'pl_2']);
    expect(includedOf(doc).map((resource) => `${resource.type}:${resource.id}`)).toEqual([
      'days:da_1',
      'days:da_2',
      'places:pl_1',
      'places:pl_2',
    ]);
  });

  it('serializes the next request from its own load, never from the one before it', async () => {
    // Its own resource, because the serializers a resource keeps are what this case is about.
    const stays = jsonApiResource('stays', z.object({ title: z.string() }), {
      relationships: {
        place: toOne(
          () => places,
          (row) => row.placeId,
          {
            load: (ids, context: TripContext) => context.places.byIds(ids),
          },
        ),
      },
    });
    const shape = { include: ['place'] };

    await stays.serialize({ id: 'st_1', title: 'Hoi An week', placeId: 'pl_1' }, shape, {
      places: placeReader(HOI_AN),
    });
    const doc = await stays.serialize({ id: 'st_2', title: 'Sa Pa week', placeId: 'pl_2' }, shape, {
      places: placeReader(SA_PA),
    });

    // A serializer kept from the first document answers this one's place with no attributes at all.
    expect(wire(doc).included).toEqual([
      { type: 'places', id: 'pl_2', attributes: { name: 'Sa Pa', province: 'Lao Cai' }, relationships: {} },
    ]);
  });

  it('carries the loader context the declaration named, so the route reaches its own client', async () => {
    // The annotation IS the assertion - a context the compiler cannot type reads `unknown` here, and `typecheck` fails.
    const context: TripContext = { places: placeReader(...PLACES) };

    const doc = await trips.serialize(trip('tr_1', 'pl_1'), { include: ['place'] }, context);

    expect(includedOf(doc).map((resource) => resource.id)).toEqual(['pl_1']);
  });

  it('throws on a foreign key that is not a string, rather than answering data: null', async () => {
    await expect(
      trips.serialize(
        { id: 'tr_1', title: 'Central coast', placeId: 5 },
        { include: ['place'] },
        { places: placeReader(...PLACES) },
      ),
    ).rejects.toThrow(TypeError);
  });

  it('throws on a loaded row whose id is not a string', async () => {
    // A loader answering { id: 5 } for the id it was asked.
    const loadBadPlace: RelationshipLoader<TripContext> = async () => [{ id: 5 } as never];
    const tripsWithBadLoad = jsonApiResource('trips', z.object({ title: z.string() }), {
      relationships: {
        place: toOne(
          () => places,
          (row) => row.placeId,
          { load: loadBadPlace },
        ),
      },
    });

    await expect(
      tripsWithBadLoad.serialize(trip('tr_1', 'pl_1'), { include: ['place'] }, { places: placeReader(...PLACES) }),
    ).rejects.toThrow(TypeError);
  });
});
