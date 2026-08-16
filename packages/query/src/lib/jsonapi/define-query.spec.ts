import { z } from 'zod';
import { defineCollectionQuery } from './define-query.js';
import { QueryNotPermitted } from '../../index.js';

const parser = defineCollectionQuery({
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['equals', 'contains'] },
    price: { operators: ['gt', 'between'], type: z.coerce.number() },
  },
  fields: { links: ['shortUrl', 'createdAt'] },
  include: ['owner'],
  maxLimit: 50,
  maxDepth: 2,
  maxNodes: 5,
});

/** The refusal a call produced. Fails loudly when a call that must refuse did not. */
function refusal(raw: Record<string, string>): QueryNotPermitted {
  try {
    parser.parse(raw);
  } catch (error) {
    if (error instanceof QueryNotPermitted) return error;
    throw error;
  }
  throw new Error('expected a refusal, got a parsed query');
}

describe('defineCollectionQuery', () => {
  it('parses everything the declaration permits', () => {
    expect(
      parser.parse({
        'page[offset]': '10',
        'page[limit]': '5',
        sort: '-createdAt,name',
        'filter[name]': 'x',
        'fields[links]': 'shortUrl',
        include: 'owner',
      }),
    ).toEqual({
      offset: 10,
      limit: 5,
      sort: [
        { field: 'createdAt', direction: 'desc' },
        { field: 'name', direction: 'asc' },
      ],
      filter: [{ field: 'name', operator: 'equals', value: 'x' }],
      fields: { links: ['shortUrl'] },
      include: ['owner'],
    });
  });

  it('names the parameter it refused, so a transport can point at it', () => {
    expect(refusal({ sort: 'secret' }).parameter).toBe('sort');
  });

  describe('refusal before execution', () => {
    it('refuses a sort on an undeclared field', () => {
      expect(refusal({ sort: 'secret' }).message).toContain('secret');
    });

    it('refuses a filter on an undeclared field', () => {
      expect(refusal({ 'filter[secret]': 'x' }).message).toContain('secret');
    });

    it('refuses an operator the field did not declare', () => {
      expect(
        refusal({
          'filter[a][condition][path]': 'name',
          'filter[a][condition][operator]': 'endsWith',
          'filter[a][condition][value]': 'x',
        }).message,
      ).toContain('endsWith');
    });

    it('accepts a different operator on the same field, one that was declared', () => {
      expect(
        parser.parse({
          'filter[a][condition][path]': 'name',
          'filter[a][condition][operator]': 'contains',
          'filter[a][condition][value]': 'x',
        }).filter,
      ).toEqual([{ field: 'name', operator: 'contains', value: 'x' }]);
    });

    it('refuses a relationship path, which no declaration lists', () => {
      expect(refusal({ 'filter[owner.name]': 'x' }).message).toContain('owner.name');
    });

    it('refuses a sparse fieldset for an undeclared type', () => {
      expect(refusal({ 'fields[orders]': 'total' }).message).toContain('orders');
    });

    it('refuses a field the type does not publish', () => {
      expect(refusal({ 'fields[links]': 'ownerId' }).message).toContain('ownerId');
    });

    it('refuses an include outside the permit-list', () => {
      expect(refusal({ include: 'orders' }).message).toContain('orders');
    });

    it('refuses a condition nested in a group, not just one at the root', () => {
      expect(
        refusal({
          'filter[g][group][conjunction]': 'or',
          'filter[a][condition][path]': 'secret',
          'filter[a][condition][value]': 'x',
          'filter[a][condition][memberOf]': 'g',
        }).message,
      ).toContain('secret');
    });
  });

  describe('unrecognised query parameters', () => {
    it('refuses a parameter outside the specification', () => {
      expect(refusal({ search: 'x' }).message).toContain('search');
    });

    it('refuses a near-miss of a reserved name rather than treating it as absent', () => {
      expect(refusal({ fitler: 'x' }).message).toContain('fitler');
    });

    it('offers no declaration that would permit one', () => {
      // The standard permits an implementation to accept custom families; this package does not.
      // Every custom parameter this codebase wanted turned out to be a value the server already
      // determined, and an escape hatch is where those land.
      //
      // `@ts-expect-error` is the assertion: it fails the gate if the option comes back, which is
      // the only way to state "this cannot be declared" in a test.
      // @ts-expect-error - a spec cannot name a custom family
      const withCustom = defineCollectionQuery({ customFamilies: ['myFlag'] });
      // `myFlag` is exactly the shape the standard reserves for a custom family. The message must
      // name it, or this passes on a refusal that happened for some other reason entirely.
      expect(() => withCustom.parse({ 'myFlag[x]': '1' })).toThrow(/myFlag\[x\]/u);
    });
  });

  describe('sparse fieldsets', () => {
    it('reads an empty value as no fields of that type', () => {
      expect(parser.parse({ 'fields[links]': '' }).fields).toEqual({ links: [] });
    });

    it('keeps an empty fieldset distinguishable from an unmentioned type', () => {
      expect(parser.parse({}).fields).toEqual({});
    });

    it('reads a listed value as those fields', () => {
      expect(parser.parse({ 'fields[links]': 'shortUrl,createdAt' }).fields).toEqual({
        links: ['shortUrl', 'createdAt'],
      });
    });
  });

  describe('values arrive typed', () => {
    it('reads a numeric field as a number rather than its text', () => {
      expect(
        parser.parse({
          'filter[a][condition][path]': 'price',
          'filter[a][condition][operator]': 'gt',
          'filter[a][condition][value]': '10',
        }).filter,
      ).toEqual([{ field: 'price', operator: 'gt', value: 10 }]);
    });

    it('types every member of a compound value', () => {
      expect(
        parser.parse({
          'filter[a][condition][path]': 'price',
          'filter[a][condition][operator]': 'between',
          'filter[a][condition][value][from]': '1',
          'filter[a][condition][value][to]': '9',
        }).filter,
      ).toEqual([{ field: 'price', operator: 'between', value: { from: 1, to: 9 } }]);
    });

    it('refuses a value the declared type cannot hold', () => {
      expect(
        refusal({
          'filter[a][condition][path]': 'price',
          'filter[a][condition][operator]': 'gt',
          'filter[a][condition][value]': 'cheap',
        }),
      ).toBeInstanceOf(QueryNotPermitted);
    });
  });

  describe('bounds', () => {
    it('refuses a tree past the declared depth', () => {
      expect(
        refusal({
          'filter[o][group][conjunction]': 'or',
          'filter[m][group][conjunction]': 'and',
          'filter[m][group][memberOf]': 'o',
          'filter[i][group][conjunction]': 'or',
          'filter[i][group][memberOf]': 'm',
        }),
      ).toBeInstanceOf(QueryNotPermitted);
    });

    it('refuses a tree past the declared node count', () => {
      expect(
        refusal({
          'filter[a]': '1',
          'filter[b]': '2',
          'filter[c]': '3',
          'filter[d]': '4',
          'filter[e]': '5',
          'filter[f]': '6',
        }),
      ).toBeInstanceOf(QueryNotPermitted);
    });
  });

  describe('an omitted permit-list permits nothing', () => {
    const bare = defineCollectionQuery();

    it.each([
      ['sort', { sort: 'name' }],
      ['filter', { 'filter[name]': 'x' }],
      ['fields', { 'fields[links]': 'shortUrl' }],
      ['include', { include: 'owner' }],
    ])('refuses %s', (_name, raw) => {
      expect(() => bare.parse(raw)).toThrow(QueryNotPermitted);
    });

    it('still resolves a page window, which needs no permit-list', () => {
      expect(bare.parse({ 'page[offset]': '5', 'page[limit]': '500' })).toMatchObject({
        offset: 5,
        limit: 100,
      });
    });
  });

  it('clamps the page window to the declared cap', () => {
    expect(parser.parse({ 'page[limit]': '500' }).limit).toBe(50);
  });

  it('validates each condition against a caller-supplied vocabulary when one is given', () => {
    const strict = defineCollectionQuery({
      filterable: { name: { operators: ['equals'] } },
      filterItem: z.object({
        field: z.string(),
        operator: z.literal('equals'),
        value: z.string().max(3),
      }),
    });
    expect(() => strict.parse({ 'filter[name]': 'abcd' })).toThrow(QueryNotPermitted);
    expect(strict.parse({ 'filter[name]': 'abc' }).filter).toEqual([
      { field: 'name', operator: 'equals', value: 'abc' },
    ]);
  });
});
