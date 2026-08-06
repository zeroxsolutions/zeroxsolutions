import { z } from 'zod';
import { defineJsonApiQuery } from './define-query.js';
import { renderJsonApiQuery } from './render-query.js';

const parser = defineJsonApiQuery({
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['equals', 'contains'] },
    price: { operators: ['gt', 'between'], type: z.coerce.number() },
    tag: { operators: ['in'] },
  },
  fields: { links: ['shortUrl', 'createdAt'] },
  include: ['owner'],
});

describe('renderJsonApiQuery', () => {
  it('renders the page window and sort into the standard names', () => {
    expect(
      renderJsonApiQuery({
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
    expect(renderJsonApiQuery({ fields: { links: ['shortUrl'], orders: [] } })).toEqual({
      'fields[links]': 'shortUrl',
      'fields[orders]': '',
    });
  });

  it('omits what the query does not carry', () => {
    expect(renderJsonApiQuery({})).toEqual({});
  });

  describe('round trip', () => {
    const roundTrip = (query: Parameters<typeof renderJsonApiQuery>[0]) =>
      parser.parse(renderJsonApiQuery(query));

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
