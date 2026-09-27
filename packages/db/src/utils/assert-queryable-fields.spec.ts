import {
  assertQueryableFields,
  InvalidQueryFilter,
  InvalidQuerySort,
} from './assert-queryable-fields.js';

interface Row {
  id: string;
  name: string;
  accessCode: string;
}

const ALLOW = { filterable: ['name'], sortable: ['name'] } as const satisfies {
  filterable: readonly (keyof Row & string)[];
  sortable: readonly (keyof Row & string)[];
};

describe('assertQueryableFields', () => {
  it('is a no-op when every filter/sort field is whitelisted', () => {
    expect(() =>
      assertQueryableFields<Row>(
        {
          filter: [{ field: 'name', operator: 'equals', value: 'x' }],
          sort: [{ field: 'name', direction: 'asc' }],
        },
        ALLOW,
      ),
    ).not.toThrow();
  });

  it('is a no-op when the query is undefined', () => {
    expect(() => assertQueryableFields<Row>(undefined, ALLOW)).not.toThrow();
  });

  it('rejects a filter on a hidden field with InvalidQueryFilter', () => {
    expect(() =>
      assertQueryableFields<Row>({ filter: [{ field: 'accessCode', operator: 'equals', value: 'x' }] }, ALLOW),
    ).toThrow(InvalidQueryFilter);
  });

  it('rejects a sort on a hidden field with InvalidQuerySort', () => {
    expect(() =>
      assertQueryableFields<Row>({ sort: [{ field: 'accessCode', direction: 'asc' }] }, ALLOW),
    ).toThrow(InvalidQuerySort);
  });

  it('names the offending field in the error message', () => {
    expect(() =>
      assertQueryableFields<Row>({ filter: [{ field: 'accessCode', operator: 'equals', value: 'x' }] }, ALLOW),
    ).toThrow('Filtering by "accessCode" is not supported.');
  });

  it('rejects a hidden field nested inside a group', () => {
    expect(() =>
      assertQueryableFields<Row>(
        {
          filter: [
            {
              conjunction: 'or',
              children: [
                { field: 'name', operator: 'equals', value: 'x' },
                { field: 'accessCode', operator: 'equals', value: 'x' },
              ],
            },
          ],
        },
        ALLOW,
      ),
      // Asserting the message, not just the type: a group node has no `field`, so a flat walk throws
      // `InvalidQueryFilter(undefined)` and passes a type-only assertion without ever reading the child.
    ).toThrow('Filtering by "accessCode" is not supported.');
  });

  it('accepts a group whose children are all whitelisted', () => {
    expect(() =>
      assertQueryableFields<Row>(
        {
          filter: [
            {
              conjunction: 'or',
              children: [
                { field: 'name', operator: 'equals', value: 'x' },
                { field: 'name', operator: 'equals', value: 'y' },
              ],
            },
          ],
        },
        ALLOW,
      ),
    ).not.toThrow();
  });

  it('rejects a hidden field nested two groups deep', () => {
    expect(() =>
      assertQueryableFields<Row>(
        {
          filter: [
            {
              conjunction: 'and',
              children: [
                {
                  conjunction: 'or',
                  children: [{ field: 'accessCode', operator: 'equals', value: 'x' }],
                },
              ],
            },
          ],
        },
        ALLOW,
      ),
    ).toThrow('Filtering by "accessCode" is not supported.');
  });

  it('accepts a filter or a sort name a resolver answers', () => {
    const query = {
      filter: [{ field: 'label.prefix', operator: 'equals' as const, value: 'a' }],
      sort: [{ field: 'label.length', direction: 'asc' as const }],
    };
    expect(() =>
      assertQueryableFields(query, { filterable: [], sortable: [] }, { filterable: ['label.prefix'], sortable: ['label.length'] }),
    ).not.toThrow();
    expect(() => assertQueryableFields(query, { filterable: [], sortable: [] })).toThrow(InvalidQueryFilter);
  });
});
