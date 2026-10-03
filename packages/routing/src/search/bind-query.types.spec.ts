import { createStaticRoute } from '../lib/create-route.js';
import { bindQuery } from './bind-query.js';
import { moderationQueryPermits, placeQueryPermits, tripStopQueryPermits } from './bind-query.testing.js';
import { defineSearch } from './define-search.js';
import { moderation, places, trip } from './define-search.testing.js';
import { day, oneOf, paging, sortOf, text } from './keys.js';

type Places = typeof placeQueryPermits;

const everyMember = bindQuery<Places>()(places, {
  filter: { q: ['name', 'contains'], region: ['province', 'contains'], status: ['status', 'equals'] },
  where: (state) => (state.q === '' ? [] : [{ field: 'name', operator: 'equals', value: state.q }]),
  sort: { place: 'name', region: 'province', status: 'status', updated: 'updatedAt' },
  fields: { places: ['name', 'status'] },
  include: ['region'],
  maxLimit: 50,
});
const stops = bindQuery<typeof tripStopQueryPermits>()(trip, {
  filter: { from: ['visitDate', 'equals'], open: ['openNow', 'equals'], price: ['entryCost', 'lte'] },
});

// @ts-expect-error - a field the permit list does not filter
bindQuery<Places>()(places, { filter: { q: ['provinse', 'contains'] } });
// @ts-expect-error - an operator the field is not granted
bindQuery<Places>()(places, { filter: { region: ['province', 'equals'] } });
// @ts-expect-error - a list mapped onto an operator taking one value
bindQuery<typeof moderationQueryPermits>()(moderation, { filter: { type: ['kind', 'equals'] } });
// @ts-expect-error - text mapped onto a field holding an enum
bindQuery<Places>()(places, { filter: { q: ['status', 'equals'] } });
// @ts-expect-error - a record key never maps
bindQuery<Places>()(places, { filter: { place: ['name', 'equals'] } });
// @ts-expect-error - the page key never maps, though its value fits the field
bindQuery<typeof tripStopQueryPermits>()(trip, { filter: { page: ['entryCost', 'lte'] } });
// @ts-expect-error - the sort key never maps, though its value fits the field
bindQuery<Places>()(places, { filter: { sort: ['name', 'equals'] } });
// @ts-expect-error - a key the route does not declare
bindQuery<Places>()(places, { filter: { nope: ['name', 'equals'] } });
bindQuery<Places>()(places, {
  // @ts-expect-error - a sort column mapped onto a field the permit list does not sort by
  sort: { place: 'publishedOn', region: 'province', status: 'status', updated: 'updatedAt' },
});
// @ts-expect-error - a sort column left unmapped
bindQuery<Places>()(places, { sort: { place: 'name', region: 'province', status: 'status' } });
// @ts-expect-error - a where condition on a field the permit list does not filter
bindQuery<Places>()(places, { where: () => [{ field: 'nope', operator: 'equals', value: 'x' }] });

const archive = defineSearch(
  createStaticRoute('/archive', () => '/archive'),
  { status: oneOf(['draft', 'deleted']), on: day() },
);
// @ts-expect-error - an offered value the field's enum does not hold
bindQuery<Places>()(archive, { filter: { status: ['status', 'equals'] } });
// @ts-expect-error - a day onto a field holding a Date
bindQuery<Places>()(archive, { filter: { on: ['publishedOn', 'equals'] } });

const wide = defineSearch(
  createStaticRoute('/wide', () => '/wide'),
  { ...paging({ sizes: [10, 100], default: 10 }) },
);
const paged = defineSearch(
  createStaticRoute('/paged', () => '/paged'),
  { q: text({ max: 20 }), ...paging({ sizes: [10, 20], default: 10 }) },
);
// @ts-expect-error - the size key never maps, though its value fits the field
bindQuery<typeof tripStopQueryPermits>()(paged, { filter: { size: ['entryCost', 'lte'] } });

// @ts-expect-error - a size past the permit list's literal maxLimit
bindQuery<Places>()(wide, {});

const thousand = defineSearch(
  createStaticRoute('/thousand', () => '/thousand'),
  { ...paging({ sizes: [10, 1000], default: 10 }) },
);
const thousandQuery = bindQuery<{ readonly maxLimit: 1000 }>()(thousand, {});
const huge = defineSearch(
  createStaticRoute('/huge', () => '/huge'),
  { ...paging({ sizes: [10, 1500], default: 10 }) },
);
// @ts-expect-error - a size of four digits past a literal maxLimit of three
bindQuery<{ readonly maxLimit: 100 }>()(huge, {});
// A wide maxLimit cannot be compared in the type; the runtime option covers it.
bindQuery<{ readonly maxLimit: number }>()(wide, {});

const onlyPaged = defineSearch(
  createStaticRoute('/only-paged', () => '/only-paged'),
  { sort: sortOf(['name'], { default: 'name' }), ...paging({ sizes: [10, 20], default: 10 }) },
);
// @ts-expect-error - a filter on a route with no key a filter may map
bindQuery<Places>()(onlyPaged, { filter: { bogus: ['name', 'contains'] } });

// A literal maxLimit of 100 holds a size of 100: the digit counts match and the digits tie.
bindQuery<{ readonly maxLimit: 100 }>()(wide, {});
// @ts-expect-error - a size past a literal maxLimit of 99, one digit short of the size's three
bindQuery<{ readonly maxLimit: 99 }>()(wide, {});

const twoHundred = defineSearch(
  createStaticRoute('/two-hundred', () => '/two-hundred'),
  { ...paging({ sizes: [50, 200], default: 50 }) },
);
// @ts-expect-error - a size past the parser's default cap, where the permit list names no maxLimit
bindQuery<typeof tripStopQueryPermits>()(twoHundred, {});
// @ts-expect-error - no permit list at all is held to the same default cap
bindQuery()(twoHundred, {});
// A size of 100 fits the default cap.
const defaultCapped = bindQuery<typeof tripStopQueryPermits>()(wide, {});
// @ts-expect-error - a size past an optional literal maxLimit, which caps the page wherever it is given
bindQuery<{ readonly maxLimit?: 50 }>()(twoHundred, {});
// An optional wide maxLimit cannot be compared in the type; the runtime option covers it.
const optionalWide = bindQuery<{ readonly maxLimit?: number }>()(twoHundred, {});

describe('the binding types', () => {
  it('cost nothing at runtime', () => {
    void [everyMember, stops, thousandQuery, defaultCapped, optionalWide];
    expect(true).toBe(true);
  });
});
