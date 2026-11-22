import { z } from 'zod';
import type { ClientCollectionQuery } from './client-query.js';
import type { GuardedCollectionQuery } from './collection-query.js';
import { permitsFor } from './permits-for.js';
import { parseCollectionQuery } from './query-parser.js';
import { renderCollectionQuery, renderQueryParams } from './render-query.js';

const permits = {
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['equals', 'contains'] },
    price: { operators: ['gt', 'between'], type: z.coerce.number() },
    tag: { operators: ['in'] },
  },
  fields: { links: ['shortUrl', 'createdAt'] },
  include: ['owner'],
} as const;

describe('renderCollectionQuery', () => {
  it('renders the page window and sort into the standard names', () => {
    expect(
      renderCollectionQuery<typeof permits>({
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
    type Fieldsets = {
      readonly fields: { readonly links: readonly ['shortUrl']; readonly orders: readonly ['total'] };
    };
    expect(renderCollectionQuery<Fieldsets>({ fields: { links: ['shortUrl'], orders: [] } })).toEqual({
      'fields[links]': 'shortUrl',
      'fields[orders]': '',
    });
  });

  it('omits what the query does not carry', () => {
    expect(renderCollectionQuery<typeof permits>({})).toEqual({});
  });

  describe('round trip', () => {
    type Query = ClientCollectionQuery<typeof permits>;
    const roundTrip = (query: Query): GuardedCollectionQuery<unknown> =>
      parseCollectionQuery(renderCollectionQuery<typeof permits>(query), permits);

    it('carries a page window, sort clauses and a group of alternatives back unchanged', () => {
      const query: Query = {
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

    it('carries a query sent as a form-urlencoded body back unchanged, the decoded body being the flat map it reads', () => {
      const query: Query = {
        offset: 20,
        limit: 10,
        sort: [{ field: 'name', direction: 'asc' }],
        filter: [
          { field: 'name', operator: 'contains', value: 'a&b=c+d %e Nguy\u1ec5n' },
          { field: 'price', operator: 'between', value: { from: 1, to: 9 } },
          { field: 'tag', operator: 'in', value: ['x', 'y'] },
        ],
        fields: { links: ['shortUrl'] },
        include: ['owner'],
      };
      const body = new URLSearchParams(renderCollectionQuery<typeof permits>(query)).toString();

      expect(parseCollectionQuery(Object.fromEntries(new URLSearchParams(body)), permits)).toEqual(query);
    });

    it('carries a compound value back in its declared type', () => {
      const query: Query = {
        filter: [{ field: 'price', operator: 'between', value: { from: 1, to: 9 } }],
      };
      expect(roundTrip(query).filter).toEqual(query.filter);
    });

    it('carries a list value back as a list', () => {
      const query: Query = { filter: [{ field: 'tag', operator: 'in', value: ['a', 'b'] }] };
      expect(roundTrip(query).filter).toEqual(query.filter);
    });

    it('carries a group nested in a group', () => {
      const query: Query = {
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
    expect(
      renderCollectionQuery<typeof permits>({
        filter: [{ field: 'openState.status', operator: 'equals', value: 'open' }],
      }),
    ).toEqual({
      'filter[openState.status]': 'open',
    });
  });

  it('keeps the long form for any other operator and for a condition inside a group', () => {
    const rendered = renderCollectionQuery<typeof permits>({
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
    // A comma inside a root `equals` value takes the long form on its own (Q4): the renderer never writes a
    // literal comma into the shorthand, since the parser would split it into an `in` list instead.
    const filter = [
      { field: 'openState.status', operator: 'equals', value: 'open' },
      { field: 'name', operator: 'equals', value: 'a,b [c]' },
      { field: 'openState.status', operator: 'in', value: ['open', 'closed'] },
    ] as const;
    const parsed = parseCollectionQuery(renderCollectionQuery<typeof permits>({ filter }), permits);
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

    const rendered = renderCollectionQuery<typeof numeric>({ filter });
    expect(rendered).toEqual({ 'filter[rating]': '5', 'filter[visible]': 'false' });
    expect(parseCollectionQuery(rendered, numeric).filter).toEqual(filter);
  });

  it('keeps the long form for a second root equals naming a field the shorthand already claimed', () => {
    const filter = [
      { field: 'name', operator: 'equals', value: 'x' },
      { field: 'name', operator: 'equals', value: 'y' },
    ] as const;

    const rendered = renderCollectionQuery<typeof permits>({ filter });
    expect(rendered['filter[name]']).toBe('x');
    expect(rendered['filter[f0][condition][path]']).toBe('name');
    expect(rendered['filter[f0][condition][value]']).toBe('y');
    expect(parseCollectionQuery(rendered, permits).filter).toEqual(filter);
  });
});

describe('the shorthand the renderer writes', () => {
  it('writes a root in of two comma-free items as a comma list', () => {
    expect(renderQueryParams({ filter: [{ field: 'status', operator: 'in', value: ['open', 'closed'] }] })).toEqual({
      'filter[status]': 'open,closed',
    });
  });

  it('writes a root in of one item in the long form, since one shorthand value reads as equals', () => {
    expect(renderQueryParams({ filter: [{ field: 'status', operator: 'in', value: ['open'] }] })).toHaveProperty(
      'filter[f0][condition][operator]',
      'in',
    );
  });

  it('writes an equals whose value holds a comma in the long form', () => {
    expect(renderQueryParams({ filter: [{ field: 'name', operator: 'equals', value: 'a,b' }] })).toEqual({
      'filter[f0][condition][path]': 'name',
      'filter[f0][condition][operator]': 'equals',
      'filter[f0][condition][value]': 'a,b',
    });
  });

  it('writes an in whose item holds a comma in the long form', () => {
    expect(renderQueryParams({ filter: [{ field: 'name', operator: 'in', value: ['a,b', 'c'] }] })).toHaveProperty(
      'filter[f0][condition][value][0]',
      'a,b',
    );
  });

  it('gives each name one shorthand key, and every later root condition on it the long form', () => {
    const rendered = renderQueryParams({
      filter: [
        { field: 'status', operator: 'in', value: ['open', 'closed'] },
        { field: 'status', operator: 'equals', value: 'open' },
      ],
    });
    expect(rendered['filter[status]']).toBe('open,closed');
    expect(rendered['filter[f0][condition][operator]']).toBe('equals');
  });

  it('parses back to the query it rendered', () => {
    const filter = [{ field: 'status', operator: 'in', value: ['open', 'closed'] }] as const;
    const permits = { filterable: { status: { operators: ['equals', 'in'] } } } as const;
    expect(parseCollectionQuery(renderQueryParams({ filter }), permits).filter).toEqual(filter);
  });
});
