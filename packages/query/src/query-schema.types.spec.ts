import { z } from 'zod';
import type { input } from 'zod';
import { collectionQuery } from './collection-query-builder.js';
import { permitsFor } from './permits-for.js';
import { collectionQuerySchema } from './query-schema.js';
import type { CollectionQueryInput } from './query-schema.js';

const places = permitsFor(
  z.object({ name: z.string(), openState: z.object({ status: z.enum(['open', 'closed', 'unknown']) }) }),
);
const permits = {
  filterable: { ...places.filter('openState.status', ['equals', 'in']), ...places.filter('name', ['contains']) },
  sortable: ['name'],
  fields: { places: ['name', 'openState'] },
  include: ['media'],
} as const;

// `typeof collectionQuerySchema<typeof permits>` does not compile: the first overload's `filterItem` bound refuses it.
const schema = collectionQuerySchema(permits);
type In = input<typeof schema>;

const ok: In = {
  sort: '-name',
  'fields[places]': 'name,openState',
  include: 'media',
  'filter[openState.status]': 'open',
  'filter[f0][condition][path]': 'name',
  'filter[f0][condition][operator]': 'contains',
  'filter[f0][condition][value]': 'hoi',
};
// @ts-expect-error - a shorthand key for a path granting neither equals nor in
const noEquals: In = { 'filter[name]': 'x' };
// @ts-expect-error - a shorthand key spelled wrong
const typo: In = { 'filter[openState.statu]': 'open' };
// @ts-expect-error - a value the attribute does not hold
const badValue: In = { 'filter[openState.status]': 'true' };
// @ts-expect-error - a sort token outside sortable
const badSort: In = { sort: 'province' };
// @ts-expect-error - a fieldset for a type the permits do not name
const badType: In = { 'fields[regions]': 'name' };

const derivedSchema = collectionQuerySchema({
  filterable: { ...permitsFor(z.object({ status: z.enum(['open', 'closed']) })).filter('status', ['equals']) },
});
type DerivedIn = input<typeof derivedSchema>;
const derivedOk: DerivedIn = { 'filter[status]': 'open' };
// @ts-expect-error - a value the enum a permitsFor entry reads does not hold
const derivedBadValue: DerivedIn = { 'filter[status]': 'nope' };

// A branded id reads plain text off the wire; the brand is what the read gives it, never what a client sends.
const brandedSchema = collectionQuerySchema({
  filterable: { ...permitsFor(z.object({ id: z.string().brand<'PlaceId'>() })).filter('id', ['equals']) },
});
type BrandedIn = input<typeof brandedSchema>;
const brandedOk: BrandedIn = { 'filter[id]': 'abc' };

const sortOnly = collectionQuerySchema({ sortable: ['x'] });
type SortOnlyIn = input<typeof sortOnly>;
// @ts-expect-error - a long-form key where the permit list grants no filter
const noLongForm: SortOnlyIn = { 'filter[f0][condition][path]': 'x' };

// A name granting only `in` still takes the shorthand key (Q4): the wire reads one value as `in [value]`.
const inOnlyDeclared = permitsFor(z.object({ activities: z.array(z.enum(['beach', 'diving'])), rating: z.number() }));
const permitsWithInOnly = {
  filterable: {
    ...inOnlyDeclared.filter('activities', ['in']),
    ...inOnlyDeclared.filter('rating', ['gt']),
  },
} as const;
type InOnlyIn = CollectionQueryInput<typeof permitsWithInOnly>;
const inOnly: InOnlyIn = { 'filter[activities]': 'beach,diving' };
// @ts-expect-error - a shorthand key for a path granting neither equals nor in
const gtOnlyRefused: InOnlyIn = { 'filter[rating]': '5' };

// The builder's result is the route's own query input, so hono takes it uncast. Assignability alone pins nothing, since
// a `Record<string, string>` is assignable to a map of optional keys; the exact type is checked below.
const built = collectionQuery<typeof permits>({
  filter: [{ field: 'openState.status', operator: 'equals', value: 'open' }],
  sort: [{ field: 'name', direction: 'desc' }],
  fields: { places: ['name'] },
  include: ['media'],
});
const routed: In = built;

describe('the schema input', () => {
  it('costs nothing at runtime', () => {
    void [
      schema,
      ok,
      noEquals,
      typo,
      badValue,
      badSort,
      badType,
      routed,
      derivedSchema,
      derivedOk,
      derivedBadValue,
      brandedSchema,
      brandedOk,
      sortOnly,
      noLongForm,
      permitsWithInOnly,
      inOnly,
      gtOnlyRefused,
    ];
    expect(true).toBe(true);
  });

  it('is what the builder returns', () => {
    expectTypeOf(built).toEqualTypeOf<In>();
  });
});
