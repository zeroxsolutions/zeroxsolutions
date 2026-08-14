import { z } from 'zod';
import type { JsonApiQuerySpec } from './define-query.js';
import { jsonApiQuerySchema } from './query-schema.js';
import { renderJsonApiQuery } from './render-query.js';

const SPEC: JsonApiQuerySpec = {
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
const documented = (spec: JsonApiQuerySpec) =>
  z.toJSONSchema(jsonApiQuerySchema(spec), { io: 'input' }) as {
    properties: Record<string, { description?: string }>;
  };

describe('jsonApiQuerySchema', () => {
  it('declares a parameter per permitted family, naming what each permits', () => {
    const { properties } = documented(SPEC);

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

  it('advertises no family the spec does not permit', () => {
    // The same inversion `defineJsonApiQuery` applies: an omitted list permits nothing, so an
    // endpoint that permits no sorting must not document a `sort` a caller would then be refused for.
    expect(Object.keys(documented({}).properties)).toEqual(['page[offset]', 'page[limit]']);
  });

  it('keeps every parameter `renderJsonApiQuery` emits, positional filter labels included', () => {
    // The one that decides the shape: a strict object drops the filter family silently, and a dropped
    // filter is every row rather than the matching ones.
    const rendered = renderJsonApiQuery({
      offset: 10,
      limit: 5,
      sort: [{ field: 'createdAt', direction: 'desc' }],
      filter: [{ field: 'price', operator: 'gt', value: 10 }],
      fields: { links: ['shortUrl'] },
      include: ['owner'],
    });

    expect(Object.keys(rendered)).toContain('filter[f0][condition][path]');
    expect(jsonApiQuerySchema(SPEC).parse(rendered)).toEqual(rendered);
  });
});
