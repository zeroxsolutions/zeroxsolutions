import { parseFilterTree, type FilterTree, type RawFilterCondition } from './filter.js';
import { MalformedQueryParam } from './query-params.js';

const condition = (field: string, operator: string, value: unknown): RawFilterCondition => ({
  field,
  operator,
  value,
});

describe('parseFilterTree', () => {
  it('reads no filter as an empty tree', () => {
    expect(parseFilterTree({})).toEqual([]);
  });

  describe('the shorthand form', () => {
    it('reads `filter[field]=value` as an equality condition at the root', () => {
      expect(parseFilterTree({ 'filter[status]': 'active' })).toEqual([
        condition('status', 'equals', 'active'),
      ]);
    });

    it('joins several shorthand conditions at the implicit root', () => {
      expect(
        parseFilterTree({ 'filter[status]': 'active', 'filter[tag]': 'a' }),
      ).toEqual([condition('status', 'equals', 'active'), condition('tag', 'equals', 'a')]);
    });
  });

  describe('the long form', () => {
    it('reads a labelled condition', () => {
      expect(
        parseFilterTree({
          'filter[cheap][condition][path]': 'price',
          'filter[cheap][condition][operator]': 'lt',
          'filter[cheap][condition][value]': '100',
        }),
      ).toEqual([condition('price', 'lt', '100')]);
    });

    it('defaults a condition with no operator to equality', () => {
      expect(
        parseFilterTree({
          'filter[a][condition][path]': 'status',
          'filter[a][condition][value]': 'active',
        }),
      ).toEqual([condition('status', 'equals', 'active')]);
    });

    it('carries two conditions on one field, which the middle form cannot express', () => {
      expect(
        parseFilterTree({
          'filter[lo][condition][path]': 'price',
          'filter[lo][condition][operator]': 'gt',
          'filter[lo][condition][value]': '10',
          'filter[hi][condition][path]': 'price',
          'filter[hi][condition][operator]': 'lt',
          'filter[hi][condition][value]': '90',
        }),
      ).toEqual([condition('price', 'gt', '10'), condition('price', 'lt', '90')]);
    });

    it('reads an indexed value list as an array', () => {
      expect(
        parseFilterTree({
          'filter[a][condition][path]': 'tag',
          'filter[a][condition][operator]': 'in',
          'filter[a][condition][value][0]': 'x',
          'filter[a][condition][value][1]': 'y',
        }),
      ).toEqual([condition('tag', 'in', ['x', 'y'])]);
    });

    it('reads a named value pair as an object', () => {
      expect(
        parseFilterTree({
          'filter[a][condition][path]': 'price',
          'filter[a][condition][operator]': 'between',
          'filter[a][condition][value][from]': '1',
          'filter[a][condition][value][to]': '9',
        }),
      ).toEqual([condition('price', 'between', { from: '1', to: '9' })]);
    });

    it('reads an operator that takes no value', () => {
      expect(
        parseFilterTree({
          'filter[a][condition][path]': 'deletedAt',
          'filter[a][condition][operator]': 'isNull',
        }),
      ).toEqual([condition('deletedAt', 'isNull', undefined)]);
    });
  });

  describe('groups', () => {
    it('joins alternatives under a group and keeps a root condition beside it', () => {
      const tree = parseFilterTree({
        'filter[tagged][condition][path]': 'tag',
        'filter[tagged][condition][value]': 'b',
        'filter[lo][condition][path]': 'price',
        'filter[lo][condition][value]': '10',
        'filter[lo][condition][memberOf]': 'any',
        'filter[hi][condition][path]': 'price',
        'filter[hi][condition][value]': '99',
        'filter[hi][condition][memberOf]': 'any',
        'filter[any][group][conjunction]': 'or',
      });
      expect(tree).toEqual([
        condition('tag', 'equals', 'b'),
        {
          conjunction: 'or',
          children: [condition('price', 'equals', '10'), condition('price', 'equals', '99')],
        },
      ] satisfies FilterTree<RawFilterCondition>[]);
    });

    it('nests a group inside another group', () => {
      expect(
        parseFilterTree({
          'filter[outer][group][conjunction]': 'or',
          'filter[inner][group][conjunction]': 'and',
          'filter[inner][group][memberOf]': 'outer',
          'filter[a][condition][path]': 'price',
          'filter[a][condition][value]': '1',
          'filter[a][condition][memberOf]': 'inner',
        }),
      ).toEqual([
        {
          conjunction: 'or',
          children: [{ conjunction: 'and', children: [condition('price', 'equals', '1')] }],
        },
      ]);
    });

    it('refuses a conjunction outside `and` and `or`', () => {
      expect(() => parseFilterTree({ 'filter[g][group][conjunction]': 'xor' })).toThrow(
        MalformedQueryParam,
      );
    });

    it('refuses a member of a group that was never declared', () => {
      expect(() =>
        parseFilterTree({
          'filter[a][condition][path]': 'price',
          'filter[a][condition][value]': '1',
          'filter[a][condition][memberOf]': 'ghost',
        }),
      ).toThrow(MalformedQueryParam);
    });

    it('refuses a group that is its own ancestor', () => {
      expect(() =>
        parseFilterTree({
          'filter[a][group][conjunction]': 'or',
          'filter[a][group][memberOf]': 'b',
          'filter[b][group][conjunction]': 'or',
          'filter[b][group][memberOf]': 'a',
        }),
      ).toThrow(MalformedQueryParam);
    });
  });

  describe('bounds', () => {
    it('refuses a tree deeper than the caller permits', () => {
      expect(() =>
        parseFilterTree(
          {
            'filter[outer][group][conjunction]': 'or',
            'filter[inner][group][conjunction]': 'and',
            'filter[inner][group][memberOf]': 'outer',
          },
          { maxDepth: 1 },
        ),
      ).toThrow(MalformedQueryParam);
    });

    it('refuses a tree with more nodes than the caller permits', () => {
      expect(() =>
        parseFilterTree({ 'filter[a]': '1', 'filter[b]': '2', 'filter[c]': '3' }, { maxNodes: 2 }),
      ).toThrow(MalformedQueryParam);
    });
  });

  describe('malformed input', () => {
    it('refuses a labelled entry that is neither a condition nor a group', () => {
      expect(() => parseFilterTree({ 'filter[a][what][x]': '1' })).toThrow(MalformedQueryParam);
    });

    it('refuses a condition with no path', () => {
      expect(() => parseFilterTree({ 'filter[a][condition][value]': '1' })).toThrow(
        MalformedQueryParam,
      );
    });

    it('refuses a group with no conjunction', () => {
      expect(() => parseFilterTree({ 'filter[a][group][memberOf]': 'b' })).toThrow(
        MalformedQueryParam,
      );
    });
  });
});
