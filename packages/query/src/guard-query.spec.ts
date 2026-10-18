import { describe, expect, it } from 'vitest';
import { guardCollectionQuery, guardResourceQuery, type ParsedCollectionQuery } from './guard-query.js';
import { QueryNotPermitted } from './query-error.js';
import type { FilterTree, RawFilterCondition } from './filter.js';

const condition = (field: string): RawFilterCondition => ({ field, operator: 'equals', value: 'x' });

// `include` stays absent: these bounds cases exercise the filter tree, not the include family, and a permit-list
// that never mentions `include` now refuses one that is merely present (Q3) - `undefined` is what an unsent
// parameter reads as.
const parsed = (filter: FilterTree<RawFilterCondition>[]): ParsedCollectionQuery => ({
  offset: 0,
  limit: 20,
  sort: [],
  filter,
  fields: {},
});

const group = (
  children: FilterTree<RawFilterCondition>[],
): { conjunction: 'and'; children: FilterTree<RawFilterCondition>[] } => ({ conjunction: 'and' as const, children });

describe('guardCollectionQuery bounds', () => {
  const permits = { filterable: { name: { operators: ['equals'] } }, maxDepth: 2, maxNodes: 3 };

  it('permits a tree inside both bounds', () => {
    expect(guardCollectionQuery(parsed([group([condition('name')])]), permits).filter).toHaveLength(1);
  });

  it('refuses a tree deeper than the caller permits', () => {
    expect(() => guardCollectionQuery(parsed([group([group([condition('name')])])]), permits)).toThrow(
      QueryNotPermitted,
    );
  });

  it('refuses a tree carrying more nodes than the caller permits', () => {
    const wide = [condition('name'), condition('name'), condition('name'), condition('name')];
    expect(() => guardCollectionQuery(parsed(wide), permits)).toThrow(QueryNotPermitted);
  });

  it('leaves an unbounded permit-list unbounded', () => {
    const deep = [group([group([group([condition('name')])])])];
    expect(() => guardCollectionQuery(parsed(deep), { filterable: { name: { operators: ['equals'] } } })).not.toThrow();
  });
});

describe('guardResourceQuery', () => {
  const permits = { fields: { classes: ['name'], subjects: ['title'] }, include: ['subject'] };

  it('answers the two families a read-one document is shaped by', () => {
    expect(guardResourceQuery({ fields: { classes: ['name'] }, include: ['subject'] }, permits)).toEqual({
      fields: { classes: ['name'], subjects: ['title'] },
      include: ['subject'],
    });
  });

  it('reads a permitted type the query names no fieldset for under its whole permitted list', () => {
    expect(guardResourceQuery({ fields: {} }, permits)).toEqual({
      fields: { classes: ['name'], subjects: ['title'] },
    });
  });

  it('keeps an empty fieldset empty, since it asks for no field of that type', () => {
    expect(guardResourceQuery({ fields: { classes: [] } }, permits).fields['classes']).toEqual([]);
  });

  it('leaves an absent include absent and an empty one empty', () => {
    expect(guardResourceQuery({ fields: {} }, permits)).not.toHaveProperty('include');
    expect(guardResourceQuery({ fields: {}, include: [] }, permits).include).toEqual([]);
  });

  it('accepts a computed name in a fieldset and hands it to no one', () => {
    const computing = { ...permits, computed: { classes: ['openState'] } };
    expect(guardResourceQuery({ fields: { classes: ['name', 'openState'] } }, computing).fields['classes']).toEqual([
      'name',
    ]);
  });

  it('fills a type the query names no fieldset for with no computed name, as a fieldset that asked for one', () => {
    const computing = {
      ...permits,
      fields: { ...permits.fields, classes: ['name', 'openState'] },
      computed: { classes: ['openState'] },
    };
    expect(guardResourceQuery({ fields: {} }, computing).fields['classes']).toEqual(['name']);
  });

  it('reads the names a computed map declares as it reads a computed list', () => {
    const computing = { ...permits, computed: { classes: { openState: { columns: ['timeZone'] } } } };
    expect(guardResourceQuery({ fields: { classes: ['name', 'openState'] } }, computing).fields['classes']).toEqual([
      'name',
    ]);
  });

  it('refuses a name that is neither permitted nor computed', () => {
    const computing = { ...permits, computed: { classes: ['openState'] } };
    expect(() => guardResourceQuery({ fields: { classes: ['closedState'] } }, computing)).toThrow(QueryNotPermitted);
  });

  it('fills only what a wider permit-list adds when it reads a query another list already guarded', () => {
    const edge = guardResourceQuery({ fields: { classes: [] } }, { fields: { classes: ['name'] } });
    expect(guardResourceQuery(edge, permits)).toEqual({ fields: { classes: [], subjects: ['title'] } });
  });

  it('refuses a relationship path the permit-list does not name', () => {
    expect(() => guardResourceQuery({ fields: {}, include: ['enrollments'] }, permits)).toThrow(QueryNotPermitted);
  });

  it('refuses a sparse fieldset naming a field of a permitted type that is not permitted', () => {
    expect(() => guardResourceQuery({ fields: { classes: ['orgId'] }, include: [] }, permits)).toThrow(
      QueryNotPermitted,
    );
  });

  it('refuses a sparse fieldset for a type the permit-list never names', () => {
    expect(() => guardResourceQuery({ fields: { teachers: ['name'] }, include: [] }, permits)).toThrow(
      QueryNotPermitted,
    );
  });

  it('permits nothing when the permit-list is omitted', () => {
    expect(() => guardResourceQuery({ fields: {}, include: ['subject'] })).toThrow(QueryNotPermitted);
  });

  it('refuses an include on a read-one that permits none', () => {
    expect(() => guardResourceQuery({ fields: {}, include: [] }, {})).toThrow(QueryNotPermitted);
  });
});

describe('requires', () => {
  const permits = {
    filterable: {
      amount: { operators: ['lte'], requires: ['currency'] },
      currency: { operators: ['equals'] },
      name: { operators: ['equals'] },
    },
    sortable: ['amount'],
    sortRequires: { amount: ['currency'] },
  } as const;
  const base = { offset: 0, limit: 20, sort: [], fields: {} };
  const amount = { field: 'amount', operator: 'lte', value: '100' };
  const currency = { field: 'currency', operator: 'equals', value: 'VND' };

  it('passes a leaf whose required sibling stands beside it in the root', () => {
    expect(() => guardCollectionQuery({ ...base, filter: [amount, currency] }, permits)).not.toThrow();
  });

  it('passes it inside a nested and group holding both', () => {
    const filter = [{ conjunction: 'and' as const, children: [amount, currency] }];
    expect(() => guardCollectionQuery({ ...base, filter }, permits)).not.toThrow();
  });

  it('refuses it alone', () => {
    expect(() => guardCollectionQuery({ ...base, filter: [amount] }, permits)).toThrow(QueryNotPermitted);
  });

  it('refuses it when the sibling sits in an enclosing group only', () => {
    const filter = [
      currency,
      { conjunction: 'or' as const, children: [amount, { field: 'name', operator: 'equals', value: 'x' }] },
    ];
    expect(() => guardCollectionQuery({ ...base, filter }, permits)).toThrow('"amount" needs "currency"');
  });

  it('refuses it when the sibling sits in a neighbouring branch', () => {
    const filter = [{ conjunction: 'or' as const, children: [amount, currency] }];
    expect(() => guardCollectionQuery({ ...base, filter }, permits)).toThrow('"amount" needs "currency"');
  });

  it('refuses an order whose required leaf is not in the root', () => {
    const sort = [{ field: 'amount', direction: 'asc' as const }];
    expect(() => guardCollectionQuery({ ...base, sort, filter: [] }, permits)).toThrow(
      'Sorting by "amount" needs "currency"',
    );
    expect(() => guardCollectionQuery({ ...base, sort, filter: [currency] }, permits)).not.toThrow();
  });
});
