import { z } from 'zod';
import type { input } from 'zod';
import type { AttributePath } from './attribute-path.js';
import { permitsFor } from './permits-for.js';
import type { CollectionQueryPermits } from './query-permits.js';
import { collectionQuerySchema } from './query-schema.js';

/**
 * The permit list the design names as the headline: every family `permitsFor` answers spreads into one list that still
 * satisfies the interface bound to the published paths. A regression turns the `satisfies` below into a compile error.
 */

const placeAttributes = z.object({
  name: z.string(),
  activities: z.array(z.enum(['beach', 'diving'])),
  openState: z.object({ status: z.enum(['open', 'closed', 'unknown']) }),
  costs: z.object({ entry: z.object({ amount: z.number(), currency: z.string() }).optional() }),
});
type PlaceAttributes = z.output<typeof placeAttributes>;

type Operator = 'equals' | 'in' | 'lte' | 'gte' | 'between';
const filterItem = z.object({ field: z.string(), operator: z.enum(['equals', 'in', 'lte', 'gte', 'between']) });

const p = permitsFor(placeAttributes);

// Exported, so the declaration emit has to name every type the entries carry: a brand nothing exports is TS4023
// in each consumer that exports its permit list.
export const placeQueryPermits = {
  filterItem,
  filterable: {
    ...p.filter('openState.status', ['equals', 'in']),
    ...p.filter('activities', ['in']),
    ...p.filter('costs.entry.amount', ['lte', 'gte', 'between'], { requires: ['costs.entry.currency'] }),
    ...p.filter('costs.entry.currency', ['equals']),
  },
  ...p.sort(['name', { path: 'costs.entry.amount', requires: ['costs.entry.currency'] }]),
} as const satisfies CollectionQueryPermits<typeof filterItem, AttributePath<PlaceAttributes>, Operator>;

const q = permitsFor(placeAttributes, { relationships: { region: {} } });
// Never called: an undeclared name throws at declaration, and these cases are for the type check alone.
const refusedDeclarations = (): void => {
  // @ts-expect-error a relationship filter grants equals and in only
  q.relationship('region', ['gt']);
  // @ts-expect-error only a declared relationship can be filtered
  q.relationship('owner', ['equals']);
  // @ts-expect-error a relationship filter reads its id off wire text
  q.relationship('region', ['equals'], { type: z.number() });
  // @ts-expect-error a hand-written filterable is not a declared one
  collectionQuerySchema({ filterable: { 'ratePlans.refundable': { operators: ['equals'] } } });
};

// A declared relationship filter is a schema's filter like any attribute's, its shorthand key taking the id as text.
const regionSchema = collectionQuerySchema({ filterable: { ...q.relationship('region', ['equals', 'in']) } });
const regionOk: input<typeof regionSchema> = { 'filter[region]': 'region_1' };

// A permit list names an attribute as deep as the depth it is declared with, and no deeper.
const reportAttributes = z.object({
  appeal: z.object({ review: z.object({ attributes: z.object({ outcome: z.enum(['upheld', 'reversed']) }) }) }),
});
const shallow = permitsFor(reportAttributes);
const deep = permitsFor(reportAttributes, { depth: 4 });
const deepPermits = {
  filterable: {
    ...deep.filter('appeal.review.attributes.outcome', ['equals'], { requires: ['appeal.review.attributes.outcome'] }),
  },
  ...deep.sort([{ path: 'appeal.review.attributes.outcome', requires: ['appeal.review.attributes.outcome'] }]),
} as const;
const deepSortable: readonly 'appeal.review.attributes.outcome'[] = deepPermits.sortable;
// Never called: these cases are for the type check alone.
const refusedPastDepth = (): void => {
  // @ts-expect-error - four segments is past the default depth of 3
  shallow.filter('appeal.review.attributes.outcome', ['equals']);
  // @ts-expect-error - a required path is held to the same depth
  shallow.filter('appeal.review', ['equals'], { requires: ['appeal.review.attributes.outcome'] });
  // @ts-expect-error - a sort path is held to the same depth
  shallow.sort(['appeal.review.attributes.outcome']);
  const shallower = permitsFor(reportAttributes, { depth: 2 });
  // @ts-expect-error - a depth below the default lowers it
  shallower.filter('appeal.review.attributes', ['equals']);
};

describe('a permit list declared through permitsFor', () => {
  it('costs nothing at runtime', () => {
    void [placeQueryPermits, refusedDeclarations, regionSchema, regionOk, deepSortable, refusedPastDepth];
    expect(true).toBe(true);
  });
});
