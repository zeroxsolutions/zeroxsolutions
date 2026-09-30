import { z } from 'zod';
import type { ZodType } from 'zod';
import { toMany, toOne } from './relationship.js';
import { readRequestDocument, requestDocumentSchema } from './request-document.js';
import { RequestConflict, RequestForbidden } from './request-refusal.js';
import { jsonApiResource } from './resource.js';

const places = jsonApiResource('places', z.object({ name: z.string() }));
const tags = jsonApiResource('tags', z.object({ label: z.string() }));
const items = jsonApiResource(
  'items',
  z.object({
    startsAt: z.iso.datetime(),
    durationMinutes: z.number().int().positive().optional(),
    note: z.string(),
  }),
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

const create = requestDocumentSchema(items, 'create', {
  attributes: ['startsAt', 'durationMinutes'],
  relationships: ['place'],
});
const update = requestDocumentSchema(items, 'update', {
  attributes: ['startsAt', 'durationMinutes'],
  relationships: ['place', 'tags'],
});

const START = '2026-10-01T09:00:00Z';
const PLACE = { data: { type: 'places', id: 'p1' } };

/** The error a parse throws, so a spec can read its class and its pointer. */
function thrownBy(parse: () => unknown): unknown {
  try {
    parse();
  } catch (error) {
    return error;
  }
  throw new Error('The parse threw nothing.');
}

/** Where each issue of a failed parse points, as a slash-joined path. */
function issuePaths(schema: ZodType, body: unknown): string[] {
  const result = schema.safeParse(body);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('/'));
}

describe('requestDocumentSchema', () => {
  describe('a create', () => {
    it('reads a document of its type carrying the members it names', () => {
      const body = { data: { type: 'items', attributes: { startsAt: START }, relationships: { place: PLACE } } };

      expect(create.parse(body)).toEqual(body);
    });

    it('keeps an optional attribute optional and a required one required', () => {
      expect(issuePaths(create, { data: { type: 'items', attributes: {}, relationships: { place: PLACE } } })).toEqual([
        'data/attributes/startsAt',
      ]);
    });

    it('throws a conflict naming /data/type for another type, out of safeParse and before any member is read', () => {
      const error = thrownBy(() => create.safeParse({ data: { type: 'trips', id: 'x', attributes: { startsAt: 9 } } }));

      expect(error).toBeInstanceOf(RequestConflict);
      expect(error).toMatchObject({ pointer: '/data/type' });
    });

    it('throws forbidden naming /data/id for a client-generated id, before an unwritten member', () => {
      const error = thrownBy(() => create.safeParse({ data: { type: 'items', id: 'i1', attributes: { note: 'n' } } }));

      expect(error).toBeInstanceOf(RequestForbidden);
      expect(error).toMatchObject({ pointer: '/data/id' });
    });

    it('throws forbidden naming an attribute the route does not write', () => {
      const error = thrownBy(() =>
        create.safeParse({
          data: { type: 'items', attributes: { startsAt: START, note: 'n' }, relationships: { place: PLACE } },
        }),
      );

      expect(error).toBeInstanceOf(RequestForbidden);
      expect(error).toMatchObject({ pointer: '/data/attributes/note' });
    });

    it('throws forbidden naming a relationship the route does not write', () => {
      const error = thrownBy(() =>
        create.safeParse({
          data: { type: 'items', attributes: { startsAt: START }, relationships: { place: PLACE, tags: { data: [] } } },
        }),
      );

      expect(error).toBeInstanceOf(RequestForbidden);
      expect(error).toMatchObject({ pointer: '/data/relationships/tags' });
    });

    it('escapes the pointer to a member whose name holds a slash or a tilde', () => {
      const error = thrownBy(() => create.safeParse({ data: { type: 'items', attributes: { 'a/b~c': 1 } } }));

      expect(error).toMatchObject({ pointer: '/data/attributes/a~1b~0c' });
    });

    it('answers a member that fails its schema as an issue at its path under data.attributes', () => {
      expect(
        issuePaths(create, {
          data: { type: 'items', attributes: { startsAt: 'nine' }, relationships: { place: PLACE } },
        }),
      ).toEqual(['data/attributes/startsAt']);
    });

    it('answers a linkage of another type than the related resource as an issue at its type', () => {
      expect(
        issuePaths(create, {
          data: {
            type: 'items',
            attributes: { startsAt: START },
            relationships: { place: { data: { type: 'tags', id: 't1' } } },
          },
        }),
      ).toEqual(['data/relationships/place/data/type']);
    });

    it('reads a to-one sent as null', () => {
      const parsed = create.parse({
        data: { type: 'items', attributes: { startsAt: START }, relationships: { place: { data: null } } },
      });

      expect(parsed.data.relationships.place.data).toBeNull();
    });

    it('leaves a body it cannot read to the schema rather than throwing', () => {
      for (const body of [null, 'x', [], {}, { data: [] }]) {
        expect(create.safeParse(body).success).toBe(false);
      }
    });

    it('answers attributes that are not an object at /data/attributes', () => {
      for (const attributes of [[], null]) {
        expect(issuePaths(create, { data: { type: 'items', attributes, relationships: { place: PLACE } } })).toEqual([
          'data/attributes',
        ]);
      }
    });

    it('requires attributes where it names a required one', () => {
      expect(issuePaths(create, { data: { type: 'items', relationships: { place: PLACE } } })).toEqual([
        'data/attributes',
      ]);
    });

    it('reads a document with no attributes where every attribute it names is optional', () => {
      const optional = requestDocumentSchema(items, 'create', {
        attributes: ['durationMinutes'],
        relationships: ['place'],
      });
      const body = { data: { type: 'items', relationships: { place: PLACE } } };

      expect(optional.parse(body)).toEqual(body);
      expect(readRequestDocument(optional.parse(body)).attributes).toEqual({});
    });
  });

  describe('the members JSON:API defines beside the fields', () => {
    const META = { source: 'spec' };
    const LINKS = { self: '/x' };
    const annotated = {
      data: {
        type: 'items',
        id: 'i1',
        lid: 'local-1',
        attributes: { startsAt: START },
        relationships: {
          place: { data: { type: 'places', id: 'p1', lid: 'local-p', meta: META }, meta: META, links: LINKS },
          tags: { data: [{ type: 'tags', id: 't1', lid: 'local-t', meta: META }], meta: META, links: LINKS },
        },
        meta: META,
        links: LINKS,
      },
      meta: META,
      jsonapi: { version: '1.1' },
    };

    it('accepts every one of them', () => {
      expect(update.parse(annotated)).toEqual(annotated);
    });

    it('accepts a lid on a create, which names no id', () => {
      const body = {
        data: { type: 'items', lid: 'local-1', attributes: { startsAt: START }, relationships: { place: PLACE } },
      };

      expect(create.parse(body)).toEqual(body);
    });

    it('hands the reader none of them', () => {
      expect(readRequestDocument(update.parse(annotated), { id: 'i1' })).toEqual({
        attributes: { startsAt: START },
        relationships: { place: 'p1', tags: ['t1'] },
      });
    });

    it.each([
      ['the document', { ...annotated, extra: 1 }, ''],
      ['the resource object', { data: { ...annotated.data, extra: 1 } }, 'data'],
      [
        'a relationship object',
        { data: { type: 'items', id: 'i1', relationships: { place: { data: null, extra: 1 } } } },
        'data/relationships/place',
      ],
      [
        'an identifier',
        {
          data: { type: 'items', id: 'i1', relationships: { place: { data: { type: 'places', id: 'p1', extra: 1 } } } },
        },
        'data/relationships/place/data',
      ],
    ])('still refuses a member it does not define on %s', (_where, body, path) => {
      expect(issuePaths(update, body)).toEqual([path]);
    });
  });

  describe('an update', () => {
    it('reads a document naming nothing but its type and id', () => {
      expect(update.parse({ data: { type: 'items', id: 'i1' } })).toEqual({ data: { type: 'items', id: 'i1' } });
    });

    it('requires the id', () => {
      expect(issuePaths(update, { data: { type: 'items' } })).toEqual(['data/id']);
    });

    it('reads a to-many as a list of identifiers', () => {
      const tagged = {
        data: { type: 'items', id: 'i1', relationships: { tags: { data: [{ type: 'tags', id: 't1' }] } } },
      };

      expect(update.parse(tagged)).toEqual(tagged);
    });

    it('throws forbidden naming an attribute the route does not write', () => {
      const error = thrownBy(() => update.safeParse({ data: { type: 'items', id: 'i1', attributes: { note: 'n' } } }));

      expect(error).toBeInstanceOf(RequestForbidden);
      expect(error).toMatchObject({ pointer: '/data/attributes/note' });
    });

    it('an update leaves out an attribute with a default', () => {
      const events = jsonApiResource(
        'events',
        z.object({
          startsAt: z.string(),
          public: z.boolean().default(false),
          capacity: z.number().catch(10),
        }),
      );
      const schema = requestDocumentSchema(events, 'update', { attributes: ['startsAt', 'public', 'capacity'] });

      expect(schema.parse({ data: { type: 'events', id: 'e1', attributes: { startsAt: 'x' } } })).toEqual({
        data: { type: 'events', id: 'e1', attributes: { startsAt: 'x' } },
      });
    });

    it('two updates parsed at once each keep only the attributes they sent, across an async check', async () => {
      const events = jsonApiResource(
        'events',
        z.object({ startsAt: z.string().refine(async () => true), public: z.boolean().default(false) }),
      );
      const schema = requestDocumentSchema(events, 'update', { attributes: ['startsAt', 'public'] });

      const first = schema.safeParseAsync({ data: { type: 'events', id: 'e1', attributes: { startsAt: 'x' } } });
      const second = schema.safeParseAsync({ data: { type: 'events', id: 'e2', attributes: { public: true } } });

      expect((await first).data?.data.attributes).toEqual({ startsAt: 'x' });
      expect((await second).data?.data.attributes).toEqual({ public: true });
    });

    it('an update leaves out an attribute whose default sits under a transform, a nullable or a readonly', () => {
      const events = jsonApiResource(
        'events',
        z.object({
          startsAt: z.string(),
          public: z
            .boolean()
            .default(false)
            .transform((value) => !value),
          capacity: z.number().default(10).nullable(),
          seats: z.number().default(4).readonly(),
        }),
      );
      const schema = requestDocumentSchema(events, 'update', {
        attributes: ['startsAt', 'public', 'capacity', 'seats'],
      });

      expect(schema.parse({ data: { type: 'events', id: 'e1', attributes: { startsAt: 'x' } } })).toEqual({
        data: { type: 'events', id: 'e1', attributes: { startsAt: 'x' } },
      });
      expect(
        schema.parse({ data: { type: 'events', id: 'e1', attributes: { public: true, capacity: null, seats: 2 } } }),
      ).toEqual({ data: { type: 'events', id: 'e1', attributes: { public: false, capacity: null, seats: 2 } } });
    });

    it('an update leaves out an attribute whose default is stacked with optional', () => {
      const events = jsonApiResource(
        'events',
        z.object({
          startsAt: z.string(),
          public: z.boolean().optional().default(false),
          capacity: z.number().default(10).optional(),
          seats: z.number().prefault(4),
        }),
      );
      const schema = requestDocumentSchema(events, 'update', {
        attributes: ['startsAt', 'public', 'capacity', 'seats'],
      });

      expect(schema.parse({ data: { type: 'events', id: 'e1', attributes: { startsAt: 'x' } } })).toEqual({
        data: { type: 'events', id: 'e1', attributes: { startsAt: 'x' } },
      });
    });

    it('an update still reads an attribute with a default that it sends', () => {
      const events = jsonApiResource('events', z.object({ public: z.boolean().default(false) }));
      const schema = requestDocumentSchema(events, 'update', { attributes: ['public'] });

      expect(schema.parse({ data: { type: 'events', id: 'e1', attributes: { public: true } } })).toEqual({
        data: { type: 'events', id: 'e1', attributes: { public: true } },
      });
    });
  });

  it('throws at declaration on an attribute the resource does not declare', () => {
    expect(() =>
      // @ts-expect-error - the name is checked at compile time too; this pins the runtime guard
      requestDocumentSchema(items, 'create', { attributes: ['startAt'] }),
    ).toThrow('"items" declares no attribute "startAt".');
  });

  it('throws at declaration on a relationship the resource does not declare', () => {
    expect(() =>
      // @ts-expect-error - the name is checked at compile time too; this pins the runtime guard
      requestDocumentSchema(items, 'update', { relationships: ['region'] }),
    ).toThrow('"items" declares no relationship "region".');
  });
});

describe('readRequestDocument', () => {
  it('hands the attributes as sent and each relationship as the id it names', () => {
    const document = create.parse({
      data: { type: 'items', attributes: { startsAt: START }, relationships: { place: PLACE } },
    });

    expect(readRequestDocument(document)).toEqual({ attributes: { startsAt: START }, relationships: { place: 'p1' } });
  });

  it('reads a cleared to-one as null and a to-many as its ids', () => {
    const document = update.parse({
      data: {
        type: 'items',
        id: 'i1',
        relationships: {
          place: { data: null },
          tags: {
            data: [
              { type: 'tags', id: 't1' },
              { type: 'tags', id: 't2' },
            ],
          },
        },
      },
    });

    expect(readRequestDocument(document, { id: 'i1' }).relationships).toEqual({ place: null, tags: ['t1', 't2'] });
  });

  it('reads a document with no attributes or relationships as none, so a handler spreads no undefined', () => {
    const document = update.parse({ data: { type: 'items', id: 'i1' } });

    expect(readRequestDocument(document, { id: 'i1' })).toEqual({ attributes: {}, relationships: {} });
  });

  it('leaves a relationship the document did not send absent', () => {
    const document = update.parse({ data: { type: 'items', id: 'i1', relationships: { place: PLACE } } });

    expect(Object.keys(readRequestDocument(document, { id: 'i1' }).relationships)).toEqual(['place']);
  });

  it('throws a conflict naming /data/id when an update names another id than its URL', () => {
    const document = update.parse({ data: { type: 'items', id: 'i2' } });

    const error = thrownBy(() => readRequestDocument(document, { id: 'i1' }));

    expect(error).toBeInstanceOf(RequestConflict);
    expect(error).toMatchObject({ pointer: '/data/id' });
  });
});
