import { z } from 'zod';
import type { CollectionQueryPermits } from '../../index.js';
import { collectionQuerySchema } from './query-schema.js';
import { renderCollectionQuery } from './render-query.js';

const PERMITS: CollectionQueryPermits = {
  maxLimit: 50,
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['equals', 'contains'] },
    price: { operators: ['gt', 'between'], type: z.coerce.number() },
  },
  fields: { links: ['shortUrl', 'createdAt'] },
  include: ['owner'],
};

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
    const query = {
      offset: 10,
      limit: 5,
      sort: [{ field: 'createdAt' as const, direction: 'desc' as const }],
      filter: [{ field: 'price', operator: 'gt', value: 10 }],
      fields: { links: ['shortUrl'] },
      include: ['owner'],
    };
    const rendered = renderCollectionQuery(query);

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
