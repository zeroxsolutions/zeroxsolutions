import { collectionQuery } from './collection-query-builder.js';
import type { PermittedCollectionQuery } from './collection-query.js';
import { renderCollectionQuery } from './render-query.js';

const permits = {
  filterable: { name: { operators: ['equals'] } },
  sortable: ['name'],
  fields: { places: ['name'] },
  include: [],
} as const;

const built = collectionQuery<typeof permits>({ filter: [{ field: 'name', operator: 'equals', value: 'x' }] });
// @ts-expect-error - a name the permit list does not grant
collectionQuery<typeof permits>({ filter: [{ field: 'province', operator: 'equals', value: 'x' }] });
// @ts-expect-error - bare strings no longer render
renderCollectionQuery({ sort: [{ field: 'anything', direction: 'asc' }] });

// @ts-expect-error - the guarded shape does not render without the permit list it was guarded under
renderCollectionQuery({
  offset: 0,
  limit: 10,
  sort: [{ field: 'anything', direction: 'asc' }],
  filter: [],
  fields: {},
});

declare const guarded: PermittedCollectionQuery<{ field: 'name'; operator: 'equals'; value: string }, typeof permits>;
const forwarded = (): Record<string, string> => renderCollectionQuery<typeof permits>(guarded);
// `P` is inferred here: a guarded collection query carries the permit list it was guarded under.
const inferred = (): Record<string, string> => renderCollectionQuery(guarded);

describe('collectionQuery', () => {
  it('renders what it was given', () => {
    void [forwarded, inferred, permits];
    expect(built).toEqual({ 'filter[name]': 'x' });
  });
});
