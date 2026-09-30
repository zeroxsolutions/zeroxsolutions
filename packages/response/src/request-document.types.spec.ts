import { z } from 'zod';
import type { input, output } from 'zod';
import { toMany, toOne } from './relationship.js';
import { readRequestDocument, requestDocumentSchema } from './request-document.js';
import { jsonApiResource } from './resource.js';

const places = jsonApiResource('places', z.object({ name: z.string() }));
const tags = jsonApiResource('tags', z.object({ label: z.string() }));
const items = jsonApiResource(
  'items',
  z.object({ startsAt: z.string(), durationMinutes: z.number().optional(), note: z.string() }),
  {
    relationships: {
      place: toOne(
        () => places,
        (row) => row['place'],
      ),
      tags: toMany(
        () => tags,
        (row) => row['tags'],
      ),
    },
  },
);

const placeCardinality: 'one' = items.relationships.place.cardinality;
// @ts-expect-error - a to-one's cardinality is the literal 'one'
const wrongCardinality: 'many' = items.relationships.place.cardinality;

const create = requestDocumentSchema(items, 'create', {
  attributes: ['startsAt', 'durationMinutes'],
  relationships: ['place'],
});
const update = requestDocumentSchema(items, 'update', { attributes: ['startsAt'], relationships: ['place', 'tags'] });
type CreateIn = input<typeof create>;
type UpdateIn = input<typeof update>;

const created: CreateIn = {
  data: {
    type: 'items',
    attributes: { startsAt: '09:00' },
    relationships: { place: { data: { type: 'places', id: 'p1' } } },
  },
};
const createdWithId: CreateIn = {
  // @ts-expect-error - a create names no id
  data: { type: 'items', id: 'i1', attributes: { startsAt: '09:00' }, relationships: { place: { data: null } } },
};
// @ts-expect-error - a create keeps a required attribute required
const missingStart: CreateIn = { data: { type: 'items', attributes: {}, relationships: { place: { data: null } } } };
const unwritten: CreateIn = {
  // @ts-expect-error - an attribute the route does not write
  data: { type: 'items', attributes: { startsAt: '09:00', note: 'x' }, relationships: { place: { data: null } } },
};
const wrongRelated: CreateIn = {
  data: {
    type: 'items',
    attributes: { startsAt: '09:00' },
    // @ts-expect-error - a linkage carries the related resource's type
    relationships: { place: { data: { type: 'tags', id: 't1' } } },
  },
};
const wrongType: CreateIn = {
  // @ts-expect-error - the endpoint's type
  data: { type: 'trips', attributes: { startsAt: '09:00' }, relationships: { place: { data: null } } },
};
// @ts-expect-error - a create naming a required attribute sends attributes
const withoutAttributes: CreateIn = { data: { type: 'items', relationships: { place: { data: null } } } };
const optionalOnly = requestDocumentSchema(items, 'create', { attributes: ['durationMinutes'] });
const optionalLeftOut: input<typeof optionalOnly> = { data: { type: 'items' } };
const annotated: CreateIn = {
  data: {
    type: 'items',
    lid: 'local-1',
    attributes: { startsAt: '09:00' },
    relationships: { place: { data: { type: 'places', id: 'p1', lid: 'local-p', meta: {} }, meta: {}, links: {} } },
    meta: {},
    links: { self: '/items' },
  },
  meta: {},
  jsonapi: { version: '1.1' },
};
const patched: UpdateIn = { data: { type: 'items', id: 'i1' } };
// @ts-expect-error - an update names its id
const patchedWithoutId: UpdateIn = { data: { type: 'items' } };
const tagsAsOne: UpdateIn = {
  // @ts-expect-error - a to-many writes a list
  data: { type: 'items', id: 'i1', relationships: { tags: { data: { type: 'tags', id: 't1' } } } },
};

// The runtime guard throws on both calls too; the try keeps this file importable while the directive checks the type.
try {
  // @ts-expect-error - an attribute the resource does not declare
  requestDocumentSchema(items, 'create', { attributes: ['startAt'] });
} catch {
  /* exercised by request-document.spec.ts */
}
try {
  // @ts-expect-error - a relationship the resource does not declare
  requestDocumentSchema(places, 'create', { relationships: ['region'] });
} catch {
  /* exercised by request-document.spec.ts */
}

// Parsed rather than declared, since a declared const has no value when vitest runs this file.
const createdDocument: output<typeof create> = create.parse(created);
const updatedDocument: output<typeof update> = update.parse(patched);
const read = readRequestDocument(createdDocument);
const readUpdate = readRequestDocument(updatedDocument, { id: 'i1' });
// @ts-expect-error - a create's document is read without an id
const createWithId = (): unknown => readRequestDocument(createdDocument, { id: 'i1' });
// @ts-expect-error - an update's document is read against the id its URL carries
const updateWithoutId = (): unknown => readRequestDocument(updatedDocument);

describe('the request document types', () => {
  it('costs nothing at runtime', () => {
    void [placeCardinality, wrongCardinality, created, createdWithId, missingStart, unwritten, wrongRelated, wrongType];
    void [withoutAttributes, optionalOnly, optionalLeftOut, annotated];
    void [patched, patchedWithoutId, tagsAsOne, createWithId, updateWithoutId];
    expect(true).toBe(true);
  });

  it('reads each relationship as the ids its linkage names', () => {
    expectTypeOf(read.relationships.place).toEqualTypeOf<string | null>();
    expectTypeOf(read.attributes.startsAt).toEqualTypeOf<string>();
    expectTypeOf(read.attributes.durationMinutes).toEqualTypeOf<number | undefined>();
    expectTypeOf(readUpdate.relationships.tags).toEqualTypeOf<string[] | undefined>();
    expectTypeOf(readUpdate.relationships.place).toEqualTypeOf<string | null | undefined>();
  });
});
