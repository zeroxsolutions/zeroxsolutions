import { z } from 'zod';
import { parseCollectionQuery } from './query-parser.js';
import { QueryNotPermitted } from './query-error.js';

const permits = {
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
};

/** Bound once so each case reads as the raw map it sends, which is what the parser takes. */
const parse = (raw: Record<string, string | undefined>): ReturnType<typeof parseCollectionQuery> =>
  parseCollectionQuery(raw, permits);

/** The refusal a call produced. Fails loudly when a call that must refuse did not. */
function refusal(raw: Record<string, string>): QueryNotPermitted {
  try {
    parse(raw);
  } catch (error) {
    if (error instanceof QueryNotPermitted) return error;
    throw error;
  }
  throw new Error('expected a refusal, got a parsed query');
}

describe('parseCollectionQuery', () => {
  it('parses everything the declaration permits', () => {
    expect(
      parse({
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

  describe('the parameter a filter refusal names', () => {
    it('names the shorthand key', () => {
      expect(refusal({ 'filter[secret]': 'x' }).parameter).toBe('filter[secret]');
    });

    it('names the long-form label', () => {
      expect(
        refusal({
          'filter[f3][condition][path]': 'name',
          'filter[f3][condition][operator]': 'gt',
          'filter[f3][condition][value]': 'x',
        }).parameter,
      ).toBe('filter[f3]');
    });

    it('names the key of a value its type refuses', () => {
      expect(
        refusal({
          'filter[f0][condition][path]': 'price',
          'filter[f0][condition][operator]': 'gt',
          'filter[f0][condition][value]': 'abc',
        }).parameter,
      ).toBe('filter[f0]');
    });

    it('carries no parameter member into the guarded condition', () => {
      expect(parse({ 'filter[name]': 'x' }).filter).toEqual([{ field: 'name', operator: 'equals', value: 'x' }]);
    });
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
        parse({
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
      // The standard permits a custom family; this package declares none. `@ts-expect-error` is the assertion - it
      // fails the gate if the option comes back, and the message must name `myFlag[x]` or any refusal would pass.
      // @ts-expect-error - a permit-list cannot name a custom family
            expect(() => parseCollectionQuery({ 'myFlag[x]': '1' }, { customFamilies: ['myFlag'] })).toThrow(/myFlag\[x\]/u);
    });
  });

  describe('sparse fieldsets', () => {
    it('reads an empty value as no fields of that type', () => {
      expect(parse({ 'fields[links]': '' }).fields).toEqual({ links: [] });
    });

    it('keeps an empty fieldset distinguishable from an unmentioned type, which reads every permitted field', () => {
      expect(parse({}).fields).toEqual({ links: ['shortUrl', 'createdAt'] });
    });

    it('reads a listed value as those fields', () => {
      expect(parse({ 'fields[links]': 'shortUrl,createdAt' }).fields).toEqual({
        links: ['shortUrl', 'createdAt'],
      });
    });
  });

  describe('compound documents', () => {
    it('reads an empty value as a request for a compound document carrying nothing', () => {
      expect(parse({ include: '' }).include).toEqual([]);
    });

    it('keeps an unsent include distinguishable from an empty one', () => {
      expect(parse({}).include).toBeUndefined();
    });
  });

  describe('values arrive typed', () => {
    it('reads a numeric field as a number rather than its text', () => {
      expect(
        parse({
          'filter[a][condition][path]': 'price',
          'filter[a][condition][operator]': 'gt',
          'filter[a][condition][value]': '10',
        }).filter,
      ).toEqual([{ field: 'price', operator: 'gt', value: 10 }]);
    });

    it('types every member of a compound value', () => {
      expect(
        parse({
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
    it.each([
      ['sort', { sort: 'name' }],
      ['filter', { 'filter[name]': 'x' }],
      ['fields', { 'fields[links]': 'shortUrl' }],
      ['include', { include: 'owner' }],
    ])('refuses %s', (_name, raw) => {
      expect(() => parseCollectionQuery(raw)).toThrow(QueryNotPermitted);
    });

    it('still resolves a page window, which needs no permit-list', () => {
      expect(parseCollectionQuery({ 'page[offset]': '5', 'page[limit]': '500' })).toMatchObject({
        offset: 5,
        limit: 100,
      });
    });
  });

  it('clamps the page window to the declared cap', () => {
    expect(parse({ 'page[limit]': '500' }).limit).toBe(50);
  });

  describe('a page value it cannot read', () => {
    it.each([
      ['page[offset]', 'x'],
      ['page[offset]', '-1'],
      ['page[offset]', '1.5'],
      ['page[offset]', ''],
      ['page[limit]', '0'],
      ['page[limit]', '-5'],
      ['page[limit]', 'ten'],
      ['page[limit]', '0x10'],
    ])('refuses %p=%p, naming it', (name, value) => {
      expect(refusal({ [name]: value }).parameter).toBe(name);
    });

    it('still clamps a limit past maxLimit', () => {
      expect(parse({ 'page[limit]': '500' }).limit).toBe(50);
    });

    it('refuses page[number] rather than answering page one', () => {
      expect(refusal({ 'page[number]': '2' }).parameter).toBe('page[number]');
    });
  });

  it('refuses a malformed fieldset key', () => {
    expect(refusal({ 'fields[links][x]': 'a' }).parameter).toBe('fields[links][x]');
  });

  describe('a family the endpoint does not support', () => {
    it.each([{ include: '' }, { include: 'owner' }])('refuses include %p where nothing is includable', (raw) => {
      expect(() => parseCollectionQuery(raw, { ...permits, include: [] })).toThrow(QueryNotPermitted);
    });

    it.each([{ sort: '' }, { sort: 'name' }])('refuses sort %p where nothing is sortable', (raw) => {
      expect(() => parseCollectionQuery(raw, { ...permits, sortable: [] })).toThrow(QueryNotPermitted);
    });

    it('keeps an empty include as a request for a compound document where include is supported', () => {
      expect(parse({ include: '' }).include).toEqual([]);
    });
  });

  it('validates each condition against a caller-supplied vocabulary when one is given', () => {
    const strictPermits = {
      filterable: { name: { operators: ['equals'] } },
      filterItem: z.object({
        field: z.string(),
        operator: z.literal('equals'),
        value: z.string().max(3),
      }),
    };
    expect(() => parseCollectionQuery({ 'filter[name]': 'abcd' }, strictPermits)).toThrow(QueryNotPermitted);
    expect(parseCollectionQuery({ 'filter[name]': 'abc' }, strictPermits).filter).toEqual([
      { field: 'name', operator: 'equals', value: 'abc' },
    ]);
  });

  describe('the shorthand comma list', () => {
    const listed = {
      filterable: {
        status: { operators: ['equals', 'in'] },
        activity: { operators: ['in'] },
        name: { operators: ['equals'] },
      },
    } as const;

    it('reads a,b as in', () => {
      expect(parseCollectionQuery({ 'filter[status]': 'open,closed' }, listed).filter).toEqual([
        { field: 'status', operator: 'in', value: ['open', 'closed'] },
      ]);
    });

    it('reads one value as equals where the name grants equals', () => {
      expect(parseCollectionQuery({ 'filter[status]': 'open' }, listed).filter).toEqual([
        { field: 'status', operator: 'equals', value: 'open' },
      ]);
    });

    it('reads one value as in [a] where the name grants only in', () => {
      expect(parseCollectionQuery({ 'filter[activity]': 'beach' }, listed).filter).toEqual([
        { field: 'activity', operator: 'in', value: ['beach'] },
      ]);
    });

    it('refuses a comma list on a name that does not grant in', () => {
      expect(() => parseCollectionQuery({ 'filter[name]': 'a,b' }, listed)).toThrow(QueryNotPermitted);
    });

    it('never splits the long form', () => {
      expect(
        parseCollectionQuery(
          { 'filter[f0][condition][path]': 'name', 'filter[f0][condition][value]': 'a,b' },
          listed,
        ).filter,
      ).toEqual([{ field: 'name', operator: 'equals', value: 'a,b' }]);
    });

    it('keeps an empty item for the field type to judge', () => {
      const typed = { filterable: { status: { operators: ['in'], type: z.enum(['open', 'closed']) } } } as const;
      expect(() => parseCollectionQuery({ 'filter[status]': 'open,' }, typed)).toThrow(QueryNotPermitted);
    });
  });
});
