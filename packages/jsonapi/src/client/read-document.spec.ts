import { jsonApiResource, type ResourceDocument } from '@zeroxsolutions/response';
import { z } from 'zod';
import { readCollection, readRelated, readRelatedList, readResource, type ResourceOf } from './read-document.js';

const subject = { type: 'subjects', id: 'subj_1', attributes: { name: 'Maths', gradeLevels: [6] } };

describe('readResource', () => {
  it('hands back the attributes with the document id, typed off the resource', () => {
    const model = readResource({ data: subject });

    // The annotation IS the assertion - an untyped document reads `unknown` here, and `typecheck` fails.
    const name: string = model.name;
    expect(name).toBe('Maths');
    expect(model.id).toBe('subj_1');
    expect(model.type).toBe('subjects');
  });
});

describe('readCollection', () => {
  it('flattens `data` and keeps the document members under their own names', () => {
    const doc = { data: [subject], meta: { total: 7 }, links: { self: '/subjects', next: null } };

    const collection = readCollection(doc);

    expect(collection.meta).toEqual({ total: 7 });
    expect(collection.links).toEqual({ self: '/subjects', next: null });
    expect(collection.data).toHaveLength(1);
    // The annotation IS the assertion - an untyped document reads `unknown` here, and `typecheck` fails.
    const name: string = collection.data[0].name;
    expect(name).toBe('Maths');
  });

  it('leaves a member the document omitted absent rather than present-and-undefined', () => {
    const collection = readCollection({ data: [subject] });

    expect(Object.keys(collection)).toEqual(['data']);
    expect(collection.data).toEqual([{ type: 'subjects', id: 'subj_1', name: 'Maths', gradeLevels: [6] }]);
  });

  it('reads an empty collection as no rows rather than throwing', () => {
    expect(readCollection({ data: [], meta: { total: 0 } }).data).toEqual([]);
  });
});

describe('readRelated', () => {
  const classDocument = {
    data: {
      type: 'classes',
      id: 'cls_1',
      attributes: { name: 'Algebra', subjectId: 'subj_1' },
      relationships: { subject: { data: { type: 'subjects', id: 'subj_1' } } },
    },
    included: [subject],
  };

  it('hands back the model an include resolved, with its attributes', () => {
    const related = readRelated<{ id: string; type: string; name: string }>(
      readResource(classDocument),
      'subject',
      'subjects',
    );

    expect(related).toEqual({ type: 'subjects', id: 'subj_1', name: 'Maths', gradeLevels: [6] });
  });

  it('answers null for a document that declared the relationship but included nothing', () => {
    /* eslint-disable-next-line @typescript-eslint/no-unused-vars -- naming `included` is what drops it */
    const { included, ...linkageOnly } = classDocument;

    expect(readRelated(readResource(linkageOnly), 'subject', 'subjects')).toBeNull();
  });

  it('answers null where the resolved model carries another type, which is a document contradicting itself', () => {
    expect(readRelated(readResource(classDocument), 'subject', 'teachers')).toBeNull();
  });

  it('answers null for a name the resource declares no relationship under', () => {
    expect(readRelated(readResource(classDocument), 'teacher', 'teachers')).toBeNull();
  });
});

describe('readRelatedList', () => {
  type Place = { id: string; type: string; name: string };

  const lake = { type: 'places', id: 'place_1', attributes: { name: 'Hoan Kiem Lake' } };
  const temple = { type: 'places', id: 'place_2', attributes: { name: 'Temple of Literature' } };
  const region = { type: 'regions', id: 'region_1', attributes: { name: 'Ha Noi' } };

  function tripDocument(
    places: { type: string; id: string }[],
    included: ResourceDocument<unknown>['included'],
  ): ResourceDocument<{ name: string }> {
    return {
      data: {
        type: 'trips',
        id: 'trip_1',
        attributes: { name: 'Ha Noi in a day' },
        relationships: {
          places: { data: places },
          region: { data: { type: 'regions', id: 'region_1' } },
        },
      },
      included,
    };
  }

  it('hands back the included members in the order the relationship lists them', () => {
    const trip = readResource(
      tripDocument(
        [
          { type: 'places', id: 'place_2' },
          { type: 'places', id: 'place_1' },
        ],
        [lake, temple],
      ),
    );

    expect(readRelatedList<Place>(trip, 'places', 'places')).toEqual([
      { type: 'places', id: 'place_2', name: 'Temple of Literature' },
      { type: 'places', id: 'place_1', name: 'Hoan Kiem Lake' },
    ]);
  });

  it('skips a member the document named but did not include, and keeps its included neighbour', () => {
    const trip = readResource(
      tripDocument(
        [
          { type: 'places', id: 'place_1' },
          { type: 'places', id: 'place_2' },
        ],
        [temple],
      ),
    );

    expect(readRelatedList<Place>(trip, 'places', 'places')).toEqual([
      { type: 'places', id: 'place_2', name: 'Temple of Literature' },
    ]);
  });

  it('skips a member of another type', () => {
    const trip = readResource(
      tripDocument(
        [
          { type: 'regions', id: 'region_1' },
          { type: 'places', id: 'place_1' },
        ],
        [region, lake],
      ),
    );

    expect(readRelatedList<Place>(trip, 'places', 'places')).toEqual([
      { type: 'places', id: 'place_1', name: 'Hoan Kiem Lake' },
    ]);
  });

  it('answers no members for a relationship whose data is empty', () => {
    expect(readRelatedList(readResource(tripDocument([], [lake])), 'places', 'places')).toEqual([]);
  });

  it('answers no members for a to-one relationship, as readRelated answers null for a to-many', () => {
    const trip = readResource(tripDocument([{ type: 'places', id: 'place_1' }], [lake, region]));

    expect(readRelatedList(trip, 'region', 'regions')).toEqual([]);
    expect(readRelated(trip, 'places', 'places')).toBeNull();
  });

  it.each([
    ['null', null],
    ['a string', 'trip_1'],
    ['a model with no such relationship', { type: 'trips', id: 'trip_1', name: 'Ha Noi in a day' }],
  ])('answers no members for %s', (_, model) => {
    expect(readRelatedList(model, 'places', 'places')).toEqual([]);
  });
});

describe('the meta a resource declares for each of its objects', () => {
  const versioned = jsonApiResource('games', z.object({ title: z.string() }), {
    meta: { schema: z.object({ version: z.int() }), of: (row) => ({ version: row['version'] as number }) },
  });
  const plain = jsonApiResource('games', z.object({ title: z.string() }));
  const game = { type: 'games', id: 'g1', attributes: { title: 'A' }, meta: { version: 3 } };

  it('keeps each item meta on the model it reads', () => {
    const read = readCollection(versioned.collectionDocument.parse({ data: [game] }));
    expect(read.data[0].meta).toEqual({ version: 3 });
    expectTypeOf(read.data[0].meta).toEqualTypeOf<{ version: number }>();
  });

  it('keeps a single resource meta', () => {
    const read = readResource(versioned.document.parse({ data: game }));
    expect(read.meta).toEqual({ version: 3 });
    expectTypeOf(read.meta).toEqualTypeOf<{ version: number }>();
  });

  it('adds no meta member to the type of a resource that declares none', () => {
    expectTypeOf<ResourceOf<typeof plain.document._output>>().not.toHaveProperty('meta');
  });
});
