import { z } from 'zod';
import type { GuardedCollectionQuery } from './collection-query.js';
import { permitsFor } from './permits-for.js';
import { parseCollectionQuery } from './query-parser.js';
import { renderCollectionQuery } from './render-query.js';

const permits = {
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['equals', 'contains'] },
    price: { operators: ['gt', 'between'], type: z.coerce.number() },
    tag: { operators: ['in'] },
  },
  fields: { links: ['shortUrl', 'createdAt'] },
  include: ['owner'],
};

describe('renderCollectionQuery', () => {
  it('renders the page window and sort into the standard names', () => {
    expect(
      renderCollectionQuery({
        offset: 10,
        limit: 5,
        sort: [
          { field: 'createdAt', direction: 'desc' },
          { field: 'name', direction: 'asc' },
        ],
      }),
    ).toEqual({ 'page[offset]': '10', 'page[limit]': '5', sort: '-createdAt,name' });
  });

  it('renders sparse fieldsets, an empty one included', () => {
    expect(renderCollectionQuery({ fields: { links: ['shortUrl'], orders: [] } })).toEqual({
      'fields[links]': 'shortUrl',
      'fields[orders]': '',
    });
  });

  it('omits what the query does not carry', () => {
    expect(renderCollectionQuery({})).toEqual({});
  });

  describe('round trip', () => {
    const roundTrip = (
      query: Parameters<typeof renderCollectionQuery>[0],
    ): GuardedCollectionQuery<unknown> => parseCollectionQuery(renderCollectionQuery(query), permits);

    it('carries a page window, sort clauses and a group of alternatives back unchanged', () => {
      const query = {
        offset: 20,
        limit: 10,
        sort: [{ field: 'name', direction: 'asc' as const }],
        filter: [
          { field: 'name', operator: 'contains', value: 'x' },
          {
            conjunction: 'or' as const,
            children: [
              { field: 'price', operator: 'gt', value: 10 },
              { field: 'price', operator: 'gt', value: 99 },
            ],
          },
        ],
        fields: { links: ['shortUrl'] },
        include: ['owner'],
      };
      expect(roundTrip(query)).toEqual(query);
    });

    it('carries a compound value back in its declared type', () => {
      const query = {
        filter: [{ field: 'price', operator: 'between', value: { from: 1, to: 9 } }],
      };
      expect(roundTrip(query).filter).toEqual(query.filter);
    });

    it('carries a list value back as a list', () => {
      const query = { filter: [{ field: 'tag', operator: 'in', value: ['a', 'b'] }] };
      expect(roundTrip(query).filter).toEqual(query.filter);
    });

    it('carries a group nested in a group', () => {
      const query = {
        filter: [
          {
            conjunction: 'or' as const,
            children: [
              {
                conjunction: 'and' as const,
                children: [{ field: 'price', operator: 'gt', value: 1 }],
              },
            ],
          },
        ],
      };
      expect(roundTrip(query).filter).toEqual(query.filter);
    });
  });
});

describe('the shorthand', () => {
  const permits = {
    filterable: {
      'openState.status': { operators: ['equals', 'in'] },
      name: { operators: ['equals', 'contains'] },
    },
    maxDepth: 2,
  } as const;

  it('writes a root equals condition as filter[path]', () => {
    expect(renderCollectionQuery({ filter: [{ field: 'openState.status', operator: 'equals', value: 'open' }] })).toEqual({
      'filter[openState.status]': 'open',
    });
  });

  it('keeps the long form for any other operator and for a condition inside a group', () => {
    const rendered = renderCollectionQuery({
      filter: [
        { field: 'name', operator: 'contains', value: 'hoi' },
        { conjunction: 'or', children: [{ field: 'name', operator: 'equals', value: 'x' }] },
      ],
    });
    expect(rendered['filter[f0][condition][operator]']).toBe('contains');
    expect(rendered['filter[f2][condition][path]']).toBe('name');
    expect(rendered['filter[f2][condition][memberOf]']).toBe('f1');
  });

  it('parses back to the query it rendered, a dotted path and a comma-holding value included', () => {
    const filter = [
      { field: 'openState.status', operator: 'equals', value: 'open' },
      { field: 'name', operator: 'equals', value: 'a,b [c]' },
      { field: 'openState.status', operator: 'in', value: ['open', 'closed'] },
    ] as const;
    const parsed = parseCollectionQuery(renderCollectionQuery({ filter }), permits);
    expect(parsed.filter).toEqual(filter);
  });

  it('writes a number and a boolean equals in the shorthand and reads both back through the type permitsFor derived', () => {
    const attributes = z.object({ rating: z.number(), visible: z.boolean() });
    const declared = permitsFor(attributes);
    const numeric = {
      filterable: { ...declared.filter('rating', ['equals']), ...declared.filter('visible', ['equals']) },
    } as const;
    const filter = [
      { field: 'rating', operator: 'equals', value: 5 },
      { field: 'visible', operator: 'equals', value: false },
    ] as const;

    const rendered = renderCollectionQuery({ filter });
    expect(rendered).toEqual({ 'filter[rating]': '5', 'filter[visible]': 'false' });
    expect(parseCollectionQuery(rendered, numeric).filter).toEqual(filter);
  });

  it('keeps the long form for a second root equals naming a field the shorthand already claimed', () => {
    const filter = [
      { field: 'name', operator: 'equals', value: 'x' },
      { field: 'name', operator: 'equals', value: 'y' },
    ] as const;

    const rendered = renderCollectionQuery({ filter });
    expect(rendered['filter[name]']).toBe('x');
    expect(rendered['filter[f0][condition][path]']).toBe('name');
    expect(rendered['filter[f0][condition][value]']).toBe('y');
    expect(parseCollectionQuery(rendered, permits).filter).toEqual(filter);
  });
});
