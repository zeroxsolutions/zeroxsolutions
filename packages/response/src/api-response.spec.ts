import { z } from 'zod';
import {
  countedCollectionMetaSchema,
  errorResponse,
  jsonApiResource,
  JSON_API_MEDIA_TYPE,
  listResponse,
  offsetPaginationLinksSchema,
  type RetryAfterHeader,
} from './index.js';

describe('errorResponse', () => {
  it('declares no header when no wait is given', () => {
    expect(errorResponse('Refused')).not.toHaveProperty('headers');
  });

  it('declares a required Retry-After in whole seconds, naming the wait it was given', () => {
    const header: RetryAfterHeader = {
      description: 'Seconds to wait before calling again: 10',
      required: true,
      schema: { type: 'integer', minimum: 1 },
    };

    expect(errorResponse('Over the ceiling', { retryAfterSeconds: 10 }).headers).toStrictEqual({
      'Retry-After': header,
    });
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'refuses %s seconds, which no Retry-After can carry',
    (retryAfterSeconds) => {
      expect(() => errorResponse('Over the ceiling', { retryAfterSeconds })).toThrow(RangeError);
    },
  );
});

describe('listResponse', () => {
  const places = jsonApiResource('places', z.object({ name: z.string() }));
  const page = { data: [{ type: 'places', id: 'p1', attributes: { name: 'Hoi An' } }] };
  const links = { self: '/v1/places', first: '/v1/places', prev: null, next: null, last: '/v1/places' };

  describe('with no members declared', () => {
    it("answers the resource's own collection document, so what it publishes is unchanged", () => {
      expect(listResponse('Places', places).content[JSON_API_MEDIA_TYPE].schema).toBe(places.collectionDocument);
    });
  });

  describe('with meta and links declared', () => {
    const schema = listResponse('Places', places, {
      meta: countedCollectionMetaSchema,
      links: offsetPaginationLinksSchema,
    }).content[JSON_API_MEDIA_TYPE].schema;

    it('accepts a page carrying its total and its links', () => {
      expect(schema.safeParse({ ...page, links, meta: { total: 3 } }).success).toBe(true);
    });

    it('refuses a page with no meta, which the route promised', () => {
      expect(schema.safeParse({ ...page, links }).success).toBe(false);
    });

    it('refuses a page with no links, which the route promised', () => {
      expect(schema.safeParse({ ...page, meta: { total: 3 } }).success).toBe(false);
    });

    it('publishes both members as required, total as a non-negative integer', () => {
      // Read through a schema rather than cast: the payload type zod declares shares no member with this one.
      const published = z
        .looseObject({
          required: z.array(z.string()).optional(),
          properties: z.looseObject({
            meta: z.looseObject({ properties: z.record(z.string(), z.unknown()) }),
            links: z.looseObject({ required: z.array(z.string()).optional() }),
          }),
        })
        .parse(z.toJSONSchema(schema));

      expect(published.required).toEqual(expect.arrayContaining(['data', 'meta', 'links']));
      expect(published.properties.meta.properties['total']).toMatchObject({ type: 'integer', minimum: 0 });
      expect(published.properties.links.required).toEqual(
        expect.arrayContaining(['self', 'first', 'last', 'prev', 'next']),
      );
    });
  });

  describe('with meta alone declared', () => {
    const schema = listResponse('Places', places, { meta: countedCollectionMetaSchema }).content[JSON_API_MEDIA_TYPE]
      .schema;

    it('keeps links optional', () => {
      expect(schema.safeParse({ ...page, meta: { total: 1 } }).success).toBe(true);
    });
  });
});
