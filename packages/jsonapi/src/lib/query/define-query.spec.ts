import { z } from 'zod';
import { JsonApiError } from '../errors/jsonapi-error.js';
import { defineJsonApiQuery } from './define-query.js';

const filterItem = z.object({
  field: z.string(),
  operator: z.enum(['equals', 'contains', 'gte']),
  value: z.union([z.string(), z.number()]),
});

const links = defineJsonApiQuery({
  filterItem,
  sortable: ['createdAt'],
  filterable: { code: ['equals'], createdAt: ['gte'] },
  fields: { links: ['code', 'shortUrl'] },
  include: ['owner'],
  maxLimit: 50,
});

/** The `source.parameter` and status of the refusal a call produced, or `null` if it did not refuse. */
function refusal(run: () => unknown): { parameter?: string; status: number } | null {
  try {
    run();
    return null;
  } catch (error) {
    if (!(error instanceof JsonApiError)) throw error;
    return { parameter: error.source?.parameter, status: error.status };
  }
}

describe('defineJsonApiQuery', () => {
  it('passes through everything the spec permits', () => {
    expect(
      links.parse({
        'page[offset]': '10',
        'page[limit]': '5',
        sort: '-createdAt',
        filter: JSON.stringify([{ field: 'code', operator: 'equals', value: 'abc' }]),
        'fields[links]': 'code,shortUrl',
        include: 'owner',
      }),
    ).toEqual({
      offset: 10,
      limit: 5,
      sort: [{ field: 'createdAt', direction: 'desc' }],
      filter: [{ field: 'code', operator: 'equals', value: 'abc' }],
      fields: { links: ['code', 'shortUrl'] },
      include: ['owner'],
    });
  });

  it('refuses a sort on a field outside the permit-list', () => {
    expect(refusal(() => links.parse({ sort: 'internalScore' }))).toEqual({
      parameter: 'sort',
      status: 400,
    });
  });

  it('refuses a filter on a field outside the permit-list', () => {
    const filter = JSON.stringify([{ field: 'userId', operator: 'equals', value: 'u1' }]);
    expect(refusal(() => links.parse({ filter }))).toEqual({ parameter: 'filter', status: 400 });
  });

  it('refuses an operator the field does not permit, even though the field is filterable', () => {
    const filter = JSON.stringify([{ field: 'code', operator: 'contains', value: 'ab' }]);
    expect(refusal(() => links.parse({ filter }))).toEqual({ parameter: 'filter', status: 400 });
  });

  it('answers 400 rather than propagating a SyntaxError on a malformed filter', () => {
    expect(refusal(() => links.parse({ filter: '{' }))).toEqual({
      parameter: 'filter',
      status: 400,
    });
  });

  it('applies the caller-supplied filter schema before the permit-list', () => {
    const filter = JSON.stringify([{ field: 'code', operator: 'equals', value: { a: 1 } }]);
    expect(() => links.parse({ filter })).toThrow();
  });

  it('refuses a sparse fieldset for an unaddressable type', () => {
    expect(refusal(() => links.parse({ 'fields[users]': 'email' }))).toEqual({
      parameter: 'fields[users]',
      status: 400,
    });
  });

  it('refuses a field the type does not publish', () => {
    expect(refusal(() => links.parse({ 'fields[links]': 'userId' }))).toEqual({
      parameter: 'fields[links]',
      status: 400,
    });
  });

  it('refuses an include outside the permit-list', () => {
    expect(refusal(() => links.parse({ include: 'owner.paymentMethods' }))).toEqual({
      parameter: 'include',
      status: 400,
    });
  });

  it('still clamps the page window', () => {
    expect(links.parse({ 'page[limit]': '999' }).limit).toBe(50);
  });

  describe('with no permit-lists', () => {
    const closed = defineJsonApiQuery();

    it.each([
      ['sort', { sort: 'createdAt' }],
      ['filter', { filter: JSON.stringify([{ field: 'code', operator: 'equals', value: 'a' }]) }],
      ['fields[links]', { 'fields[links]': 'code' }],
      ['include', { include: 'owner' }],
    ])('refuses %s', (parameter, raw) => {
      expect(refusal(() => closed.parse(raw))).toEqual({ parameter, status: 400 });
    });

    it('still resolves a page window, which needs no permit-list', () => {
      expect(closed.parse({ 'page[offset]': '5' })).toMatchObject({ offset: 5, limit: 20 });
    });
  });
});
