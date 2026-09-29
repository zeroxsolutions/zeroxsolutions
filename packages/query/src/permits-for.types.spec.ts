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
  // @ts-expect-error a hand-written filterable is not a declared one
  collectionQuerySchema({ filterable: { 'ratePlans.refundable': { operators: ['equals'] } } });
};

// A declared relationship filter is a schema's filter like any attribute's, its shorthand key taking the id as text.
const regionSchema = collectionQuerySchema({ filterable: { ...q.relationship('region', ['equals', 'in']) } });
const regionOk: input<typeof regionSchema> = { 'filter[region]': 'region_1' };

describe('a permit list declared through permitsFor', () => {
  it('costs nothing at runtime', () => {
    void [placeQueryPermits, refusedDeclarations, regionSchema, regionOk];
    expect(true).toBe(true);
  });
});
