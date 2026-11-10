import { z } from 'zod';
import { permitsFor } from './permits-for.js';
import { collectionQuerySchema } from './query-schema.js';

const attributes = z.object({
  name: z.string(),
  activities: z.array(z.enum(['beach', 'diving'])),
  visible: z.boolean(),
  openState: z.discriminatedUnion('status', [
    z.object({ status: z.literal('unknown'), rank: z.number() }),
    z.object({ status: z.literal('open'), until: z.string(), rank: z.number() }),
  ]),
  stars: z.literal(5),
  host: z.object({ id: z.number() }).nullable(),
  policy: z.object({ rank: z.number() }).default({ rank: 1 }),
  costs: z.object({ entry: z.object({ amount: z.number().int(), currency: z.string().length(3) }).optional() }),
});
const p = permitsFor(attributes);

describe('permitsFor', () => {
  it('reads a number at a nested path off the wire text', () => {
    const { 'costs.entry.amount': amount } = p.filter('costs.entry.amount', ['lte']);
    expect(amount.type.parse('100000')).toBe(100000);
    expect(amount.type.safeParse('').success).toBe(false);
    expect(amount.type.safeParse('1.5').success).toBe(false);
  });

  it('reads a number from its decimal digits and nothing else', () => {
    const amount = p.filter('costs.entry.amount', ['lte'])['costs.entry.amount'].type;
    expect(amount.safeParse('0x10').success).toBe(false);
    expect(amount.safeParse('1e3').success).toBe(false);
  });

  it('reads a number every member of a union holds off the wire text', () => {
    expect(p.filter('openState.rank', ['lte'])['openState.rank'].type.parse('5')).toBe(5);
  });

  it('reads a number literal off the wire text', () => {
    const stars = p.filter('stars', ['equals']).stars.type;
    expect(stars.parse('5')).toBe(5);
    expect(stars.safeParse('4').success).toBe(false);
  });

  it('steps through a nullable and a defaulted object', () => {
    expect(p.filter('host.id', ['equals'])['host.id'].type.parse('7')).toBe(7);
    expect(p.filter('policy.rank', ['equals'])['policy.rank'].type.parse('2')).toBe(2);
  });

  it('reads a list element as the element type', () => {
    expect(p.filter('activities', ['in']).activities.type.parse('beach')).toBe('beach');
    expect(p.filter('activities', ['in']).activities.type.safeParse('ski').success).toBe(false);
  });

  it('reads a discriminant as the union of its literals', () => {
    const status = p.filter('openState.status', ['equals'])['openState.status'].type;
    expect(status.parse('open')).toBe('open');
    expect(status.safeParse('closed').success).toBe(false);
  });

  it('reads a boolean as the two words and nothing else', () => {
    const visible = p.filter('visible', ['equals']).visible.type;
    expect(visible.parse('false')).toBe(false);
    expect(visible.safeParse('yes').success).toBe(false);
  });

  it('carries requires on the entry and answers sort requirements beside the names', () => {
    expect(
      p.filter('costs.entry.amount', ['lte'], { requires: ['costs.entry.currency'] })['costs.entry.amount'].requires,
    ).toEqual(['costs.entry.currency']);
    expect(p.sort(['name', { path: 'costs.entry.amount', requires: ['costs.entry.currency'] }])).toEqual({
      sortable: ['name', 'costs.entry.amount'],
      sortRequires: { 'costs.entry.amount': ['costs.entry.currency'] },
    });
  });

  it('refuses a path the schema does not hold, at declaration', () => {
    expect(() => p.filter('costs.parking.amount' as never, ['lte'])).toThrow('costs.parking.amount');
  });

  it('refuses a path that lands on an object, which no text can spell, at declaration', () => {
    expect(() => p.filter('costs.entry', ['equals'])).toThrow('costs.entry');
    expect(() => p.sort(['openState'])).toThrow('openState');
  });

  it('refuses a filter on a value no text can spell, at declaration', () => {
    const p = permitsFor(
      z.object({ at: z.date(), big: z.bigint(), mark: z.symbol(), label: z.union([z.string(), z.null()]) }),
    );
    expect(() => p.filter('at', ['equals'])).toThrow('"at"');
    expect(() => p.filter('big', ['equals'])).toThrow('"big"');
    expect(() => p.filter('mark', ['equals'])).toThrow('"mark"');
    expect(p.filter('label', ['equals']).label.type.parse('x')).toBe('x');
  });

  it('refuses a required path the schema does not hold, at declaration', () => {
    expect(() => p.filter('name', ['equals'], { requires: ['costs.entry.currenc' as never] })).toThrow(
      'costs.entry.currenc',
    );
    expect(() => p.sort([{ path: 'name', requires: ['costs.entry.currenc' as never] }])).toThrow('costs.entry.currenc');
  });

  it('reads a path past three segments where the declaration raises the depth', () => {
    const appeal = z.object({ review: z.object({ attributes: z.object({ rank: z.number() }) }) });
    const deep = permitsFor(z.object({ appeal }), { depth: 4 });
    expect(deep.filter('appeal.review.attributes.rank', ['lte'])['appeal.review.attributes.rank'].type.parse('2')).toBe(
      2,
    );
    expect(deep.sort(['appeal.review.attributes.rank']).sortable).toEqual(['appeal.review.attributes.rank']);
  });
});

describe('a relationship filter', () => {
  const relationships = { region: {}, tags: {} };
  const q = permitsFor(attributes, { relationships });

  it('reads an id as text, under the operators it grants', () => {
    const entry = q.relationship('region', ['equals', 'in']).region;
    expect(entry.operators).toEqual(['equals', 'in']);
    expect(entry.type.parse('region_1')).toBe('region_1');
  });

  it('reads an id through the type it is given, so the guard answers the id that type decodes', () => {
    const regionId = z
      .string()
      .regex(/^region_\w+$/)
      .transform((id) => id.slice('region_'.length));
    const schema = collectionQuerySchema({
      filterable: { ...q.relationship('region', ['equals'], { type: regionId }) },
    });
    expect(schema.parse({ 'filter[region]': 'region_7' }).filter).toEqual([
      { field: 'region', operator: 'equals', value: '7' },
    ]);
    expect(() => schema.parse({ 'filter[region]': 'tag_7' })).toThrow('"tag_7" is not a valid value for "region".');
  });

  it('throws at declaration on a name the resource does not relate', () => {
    expect(() => (q.relationship as (name: string, ops: readonly string[]) => unknown)('owner', ['equals'])).toThrow(
      'owner',
    );
  });
});
