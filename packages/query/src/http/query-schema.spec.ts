import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { QueryNotPermitted } from '../lib/query-error.js';
import { collectionQuerySchema, resourceQuerySchema } from './query-schema.js';
import { renderCollectionQuery } from './render-query.js';

const schema = collectionQuerySchema({
  sortable: ['name', 'createdAt'],
  filterable: {
    name: { operators: ['equals', 'contains'] },
    price: { operators: ['gt'], type: z.coerce.number() },
  },
  fields: { items: ['name'] },
  include: ['author'],
  maxLimit: 50,
  maxDepth: 2,
  maxNodes: 3,
});

/**
 * The two refusals are different kinds and a route answers them differently, so a test says which.
 *
 * A shape breach (a page size past the cap, a family that is not JSON, an undeclared parameter) is a `ZodError` that
 * `safeParse` returns. A permit-list breach throws `QueryNotPermitted` straight past `safeParse` (measured 2026-08-28
 * against zod 4.3.6), because the transport maps it by type - folding it into a `ZodError` would render "not permitted"
 * as a shape complaint and lose the code a client branches on.
 */
const rejectsShape = (raw: Record<string, string>): void => expect(schema.safeParse(raw).success).toBe(false);
const refusesPermit = (raw: Record<string, string>): void =>
  expect(() => schema.parse(raw)).toThrow(QueryNotPermitted);

describe('collectionQuerySchema (the JSON spelling)', () => {
  it('reads every family off JSON and hands back the guarded shape', () => {
    expect(
      schema.parse({
        offset: '10',
        limit: '5',
        sort: JSON.stringify([{ field: 'name', direction: 'desc' }]),
        filter: JSON.stringify([{ field: 'price', operator: 'gt', value: '9' }]),
        fields: JSON.stringify({ items: ['name'] }),
        include: JSON.stringify(['author']),
      }),
    ).toEqual({
      offset: 10,
      limit: 5,
      sort: [{ field: 'name', direction: 'desc' }],
      // `9` arrived as text and left as a number: the field declared its type, so the guard read it.
      filter: [{ field: 'price', operator: 'gt', value: 9 }],
      fields: { items: ['name'] },
      include: ['author'],
    });
  });

  it('defaults the page window when the client sends none', () => {
    expect(schema.parse({})).toMatchObject({ offset: 0, limit: 20, sort: [], filter: [] });
  });

  it('refuses a page size past the cap rather than clamping it', () => {
    rejectsShape({ limit: '10000' });
  });

  it('refuses a parameter the permit-list never declared', () => {
    rejectsShape({ scope: 'all' });
  });

  it('refuses a family whose JSON cannot be read', () => {
    rejectsShape({ filter: 'not json' });
  });

  it.each([
    ['an unlisted sort field', { sort: JSON.stringify([{ field: 'secret', direction: 'asc' }]) }],
    ['an unlisted filter field', { filter: JSON.stringify([{ field: 'secret', operator: 'equals', value: 'x' }]) }],
    ['an operator the field does not permit', { filter: JSON.stringify([{ field: 'name', operator: 'gt', value: 'x' }]) }],
    ['an unlisted include path', { include: JSON.stringify(['secrets']) }],
    ['an unlisted field of a permitted type', { fields: JSON.stringify({ items: ['secret'] }) }],
  ])('refuses %s', (_case, raw) => {
    refusesPermit(raw);
  });

  it('reads back exactly what renderCollectionQuery wrote', () => {
    const composed = {
      offset: 5,
      limit: 10,
      sort: [{ field: 'name', direction: 'asc' as const }],
      filter: [{ field: 'name', operator: 'contains', value: 'a' }],
      include: ['author'],
    };
    expect(schema.parse(renderCollectionQuery(composed))).toMatchObject(composed);
  });
});

describe('resourceQuerySchema', () => {
  const resource = resourceQuerySchema({ fields: { items: ['name'] }, include: ['author'] });

  it('reads both families off their JSON text', () => {
    const raw = { fields: JSON.stringify({ items: ['name'] }), include: JSON.stringify(['author']) };
    expect(resource.parse(raw)).toEqual({ fields: { items: ['name'] }, include: ['author'] });
  });

  it('leaves `include` absent where the request sent none, and empty where it sent an empty one', () => {
    expect(resource.parse({})).toEqual({ fields: {} });
    expect(resource.parse({}).include).toBeUndefined();
    expect(resource.parse({ include: JSON.stringify([]) }).include).toEqual([]);
  });

  it('refuses a relationship path outside the permit-list', () => {
    expect(() => resource.parse({ include: JSON.stringify(['owner']) })).toThrow(QueryNotPermitted);
  });

  it('declares no parameter at all for an omitted permit-list', () => {
    expect(resourceQuerySchema({}).safeParse({ include: JSON.stringify(['author']) }).success).toBe(false);
  });

  it('refuses a collection family, which one resource has nowhere to put', () => {
    expect(resource.safeParse({ offset: '0' }).success).toBe(false);
  });
});
