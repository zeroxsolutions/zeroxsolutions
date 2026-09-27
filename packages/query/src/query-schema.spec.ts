import { z } from 'zod';
import type { ClientCollectionQuery } from './client-query.js';
import { QueryNotPermitted } from './query-error.js';
import { type CollectionQueryPermits, type ResourceQueryPermits } from './query-permits.js';
import { collectionQuerySchema, resourceQuerySchema } from './query-schema.js';
import { renderCollectionQuery } from './render-query.js';

const PERMITS = {
  maxLimit: 50,
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['equals', 'contains'] },
    price: { operators: ['gt', 'between'], type: z.coerce.number() },
  },
  fields: { links: ['shortUrl', 'createdAt'] },
  include: ['owner'],
} as const satisfies CollectionQueryPermits;

/** What a document generator sees - the shape a route hands `request.query`. */
const documented = (
  permits: CollectionQueryPermits,
): { properties: Record<string, { description?: string }> } =>
  z.toJSONSchema(collectionQuerySchema(permits), { io: 'input' }) as {
    properties: Record<string, { description?: string }>;
  };

describe('collectionQuerySchema', () => {
  it('declares a parameter per permitted family, naming what each permits', () => {
    const { properties } = documented(PERMITS);

    expect(Object.keys(properties).sort()).toEqual([
      'fields[links]',
      'filter',
      'include',
      'page[limit]',
      'page[offset]',
      'sort',
    ]);
    expect(properties['page[limit]']?.description).toContain('1-50');
    expect(properties['sort']?.description).toContain('`name`, `createdAt`');
    expect(properties['filter']?.description).toContain('`price` (gt, between)');
    expect(properties['fields[links]']?.description).toContain('`shortUrl`, `createdAt`');
    expect(properties['include']?.description).toContain('`owner`');
  });

  it('advertises no family the permit-list omits', () => {
    // The inversion reaches the document too: an endpoint permitting no sorting must not advertise a `sort` it refuses.
    expect(Object.keys(documented({}).properties)).toEqual(['page[offset]', 'page[limit]']);
  });

  it('reads back what `renderCollectionQuery` wrote, positional filter labels included', () => {
    // The one that decides the shape: a strict input object drops the filter family silently, and that is every row.
    const query: ClientCollectionQuery<typeof PERMITS> = {
      offset: 10,
      limit: 5,
      sort: [{ field: 'createdAt', direction: 'desc' }],
      filter: [{ field: 'price', operator: 'gt', value: 10 }],
      fields: { links: ['shortUrl'] },
      include: ['owner'],
    };
    const rendered = renderCollectionQuery<typeof PERMITS>(query);

    expect(Object.keys(rendered)).toContain('filter[f0][condition][path]');
    expect(collectionQuerySchema(PERMITS).parse(rendered)).toEqual(query);
  });

  it('refuses through the schema, so a route cannot read the query past the permit-list', () => {
    // Delete the pipe and `request.query` hands back the raw map - every unlisted field and operator is then permitted.
    expect(() => collectionQuerySchema(PERMITS).parse({ sort: 'secret' })).toThrow(
      /Sorting by "secret" is not supported/,
    );
  });
});

describe('resourceQuerySchema', () => {
  const PERMITS: ResourceQueryPermits = { fields: { links: ['shortUrl'] }, include: ['owner'] };
  const resource = resourceQuerySchema(PERMITS);

  it('declares a parameter per permitted family and none for the collection ones', () => {
    const { properties } = z.toJSONSchema(resourceQuerySchema(PERMITS), { io: 'input' }) as {
      properties: Record<string, unknown>;
    };

    expect(Object.keys(properties).sort()).toEqual(['fields[links]', 'include']);
  });

  it('reads the bracket fieldset and the comma-separated include', () => {
    expect(resource.parse({ 'fields[links]': 'shortUrl', include: 'owner' })).toEqual({
      fields: { links: ['shortUrl'] },
      include: ['owner'],
    });
  });

  it('leaves `include` absent where the parameter was not sent, and empty where it was sent empty', () => {
    expect(resource.parse({}).include).toBeUndefined();
    expect(resource.parse({ include: '' }).include).toEqual([]);
  });

  it('refuses a relationship path outside the permit-list', () => {
    expect(() => resource.parse({ include: 'author' })).toThrow(QueryNotPermitted);
  });

  it('refuses a collection family, which one resource has nowhere to put', () => {
    expect(() => resource.parse({ 'page[limit]': '10' })).toThrow(QueryNotPermitted);
  });
});
