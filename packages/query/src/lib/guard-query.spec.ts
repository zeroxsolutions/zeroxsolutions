import { describe, expect, it } from 'vitest';
import { guardCollectionQuery, type ParsedCollectionQuery } from './guard-query.js';
import { QueryNotPermitted } from './query-error.js';
import type { FilterTree, RawFilterCondition } from './filter.js';

const condition = (field: string): RawFilterCondition => ({ field, operator: 'equals', value: 'x' });

const parsed = (filter: FilterTree<RawFilterCondition>[]): ParsedCollectionQuery => ({
  offset: 0,
  limit: 20,
  sort: [],
  filter,
  fields: {},
  include: [],
});

const group = (children: FilterTree<RawFilterCondition>[]) => ({ conjunction: 'and' as const, children });

/**
 * The bounds are asserted here rather than beside either parser because **both spellings produce this
 * same tree**. Held in a parser, each would carry its own copy and the two would drift on how deep is
 * too deep - which is the kind of difference nothing reports, since each spelling's own suite would
 * stay green.
 */
describe('guardCollectionQuery bounds', () => {
  const spec = { filterable: { name: { operators: ['equals'] } }, maxDepth: 2, maxNodes: 3 };

  it('permits a tree inside both bounds', () => {
    expect(guardCollectionQuery(parsed([group([condition('name')])]), spec).filter).toHaveLength(1);
  });

  it('refuses a tree deeper than the caller permits', () => {
    expect(() => guardCollectionQuery(parsed([group([group([condition('name')])])]), spec)).toThrow(
      QueryNotPermitted,
    );
  });

  it('refuses a tree carrying more nodes than the caller permits', () => {
    const wide = [condition('name'), condition('name'), condition('name'), condition('name')];
    expect(() => guardCollectionQuery(parsed(wide), spec)).toThrow(QueryNotPermitted);
  });

  it('leaves an unbounded spec unbounded', () => {
    const deep = [group([group([group([condition('name')])])])];
    expect(() =>
      guardCollectionQuery(parsed(deep), { filterable: { name: { operators: ['equals'] } } }),
    ).not.toThrow();
  });
});
