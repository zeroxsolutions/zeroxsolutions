import { z } from 'zod';
import type { ClientCollectionQuery } from './client-query.js';
import { permitsFor } from './permits-for.js';

const status = z.enum(['open', 'closed', 'unknown']);
const amount = z.string().pipe(z.coerce.number());

const permits = {
  filterable: {
    'openState.status': { operators: ['equals', 'in'], type: status },
    'costs.entry.amount': { operators: ['lte', 'between'], type: amount },
    name: { operators: ['isNull'] },
  },
  sortable: ['name', 'costs.entry.amount'],
  fields: { places: ['name', 'media'], media: ['url'] },
  computed: { places: ['openState'] },
  include: ['media'],
  maxDepth: 2,
} as const;

type Q = ClientCollectionQuery<typeof permits>;

const ok: Q = {
  filter: [
    { field: 'openState.status', operator: 'in', value: ['open', 'closed'] },
    { field: 'costs.entry.amount', operator: 'between', value: { to: 100000 } },
    { field: 'name', operator: 'isNull' },
    { conjunction: 'or', children: [{ field: 'openState.status', operator: 'equals', value: 'open' }] },
  ],
  sort: [{ field: 'costs.entry.amount', direction: 'desc' }],
  fields: { places: ['name', 'openState'], media: [] },
  include: ['media'],
};
// A computed map names its attributes by its keys, as a computed list names them by its members.
const mapped = {
  fields: { places: ['name'] },
  computed: { places: { openState: { columns: ['timeZone'] } } },
} as const;
const computedByKey: ClientCollectionQuery<typeof mapped> = { fields: { places: ['name', 'openState'] } };
// @ts-expect-error - a key the computed map does not hold
const unknownComputed: ClientCollectionQuery<typeof mapped> = { fields: { places: ['closedState'] } };
// @ts-expect-error - operator not granted on this field
const badOperator: Q = { filter: [{ field: 'openState.status', operator: 'lte', value: 'open' }] };
// @ts-expect-error - value outside the attribute's own values
const badValue: Q = { filter: [{ field: 'openState.status', operator: 'equals', value: 'true' }] };
// @ts-expect-error - `in` takes a list
const badShape: Q = { filter: [{ field: 'openState.status', operator: 'in', value: 'open' }] };
// @ts-expect-error - an amount is a number in the domain, not the wire text
const wireValue: Q = { filter: [{ field: 'costs.entry.amount', operator: 'lte', value: '100' }] };
// @ts-expect-error - not sortable
const badSort: Q = { sort: [{ field: 'openState.status', direction: 'asc' }] };
// @ts-expect-error - not a member of places
const badField: Q = { fields: { places: ['province'] } };
// @ts-expect-error - not a permitted path
const badInclude: Q = { include: ['media.owner'] };
// @ts-expect-error - maxDepth 2 allows one level of group, not two
const tooDeep: Q = { filter: [{ conjunction: 'and', children: [{ conjunction: 'or', children: [] }] }] };

type Flat = ClientCollectionQuery<{ filterable: { name: { operators: ['equals'] } }; maxDepth: 1 }>;
// @ts-expect-error - maxDepth 1 allows no group
const noGroup: Flat = { filter: [{ conjunction: 'or', children: [] }] };

type Unbounded = ClientCollectionQuery<{ filterable: { name: { operators: ['equals'] } } }>;
const nested: Unbounded = {
  filter: [
    {
      conjunction: 'or',
      children: [{ conjunction: 'and', children: [{ field: 'name', operator: 'equals', value: 'x' }] }],
    },
  ],
};
const fourLevels: Unbounded = {
  filter: [
    {
      conjunction: 'or',
      children: [
        { conjunction: 'and', children: [{ conjunction: 'or', children: [{ conjunction: 'and', children: [] }] }] },
      ],
    },
  ],
};
const fiveLevels: Unbounded = {
  filter: [
    {
      conjunction: 'or',
      children: [
        {
          conjunction: 'and',
          children: [
            {
              conjunction: 'or',
              // @ts-expect-error - an undeclared depth is typed four levels of group deep
              children: [{ conjunction: 'and', children: [{ conjunction: 'or', children: [] }] }],
            },
          ],
        },
      ],
    },
  ],
};

type WideDepth = ClientCollectionQuery<{ filterable: { name: { operators: ['equals'] } }; maxDepth: number }>;
const wideNested: WideDepth = {
  filter: [
    {
      conjunction: 'or',
      children: [
        { conjunction: 'and', children: [{ conjunction: 'or', children: [{ conjunction: 'and', children: [] }] }] },
      ],
    },
  ],
};

type PastDown = ClientCollectionQuery<{ filterable: { name: { operators: ['equals'] } }; maxDepth: 10 }>;
const pastDownFour: PastDown = {
  filter: [
    {
      conjunction: 'or',
      children: [
        { conjunction: 'and', children: [{ conjunction: 'or', children: [{ conjunction: 'and', children: [] }] }] },
      ],
    },
  ],
};
const pastDownFive: PastDown = {
  filter: [
    {
      conjunction: 'or',
      children: [
        {
          conjunction: 'and',
          children: [
            {
              conjunction: 'or',
              // @ts-expect-error - a maxDepth past four levels of group is still typed four levels deep
              children: [{ conjunction: 'and', children: [{ conjunction: 'or', children: [] }] }],
            },
          ],
        },
      ],
    },
  ],
};

type NoFilter = ClientCollectionQuery<{ filterable: { name: { operators: ['equals'] } }; maxDepth: 0 }>;
const emptyFilter: NoFilter = { filter: [] };
// @ts-expect-error - maxDepth 0 refuses every condition
const anyCondition: NoFilter = { filter: [{ field: 'name', operator: 'equals', value: 'x' }] };

const rated = permitsFor(z.object({ rating: z.number(), province: z.string() }));
const derived = {
  filterable: { ...rated.filter('rating', ['equals', 'in']) },
  ...rated.sort(['province']),
} as const;
type Derived = ClientCollectionQuery<typeof derived>;

const byRating: Derived = {
  filter: [{ field: 'rating', operator: 'in', value: [4, 5] }],
  sort: [{ field: 'province', direction: 'asc' }],
};
// @ts-expect-error - a rating is a number in the domain
const ratingText: Derived = { filter: [{ field: 'rating', operator: 'equals', value: '5' }] };

interface Declared {
  fields: { places: 'name'[] };
  include: 'media'[];
}
type FromShape = ClientCollectionQuery<Declared>;
const fromShape: FromShape = { fields: { places: ['name'] }, include: ['media'] };
// @ts-expect-error - not a member of places
const fromShapeField: FromShape = { fields: { places: ['province'] } };

describe('ClientCollectionQuery', () => {
  it('costs nothing at runtime', () => {
    void [ok, badOperator, badValue, badShape, wireValue, badSort, badField, badInclude, tooDeep, noGroup, nested];
    void [fourLevels, fiveLevels, wideNested, byRating, ratingText, fromShape, fromShapeField, permits, derived];
    void [pastDownFour, pastDownFive, emptyFilter, anyCondition, computedByKey, unknownComputed, mapped];
    expect(true).toBe(true);
  });
});
