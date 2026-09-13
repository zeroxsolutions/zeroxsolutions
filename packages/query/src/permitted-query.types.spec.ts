import { guardResourceQuery } from './guard-query.js';
import type { PermittedResourceQuery, ResourceQuery } from './collection-query.js';

/**
 * The narrowing a permit-list declared `as const` buys. A regression turns a `@ts-expect-error` below into an unused
 * directive, so this file only counts where `typecheck` covers spec files.
 */

const permits = {
  fields: { profiles: ['displayName', 'interests'], interests: ['interest'] },
  computed: { profiles: ['openState'] },
  include: ['interests'],
} as const;

type ProfileQuery = PermittedResourceQuery<typeof permits>;

const asked = { fields: { profiles: ['displayName'] }, include: ['interests'] } satisfies ProfileQuery;
// @ts-expect-error - `timezone` is not a permitted field of `profiles`
const unpermittedField = { fields: { profiles: ['timezone'] } } satisfies ProfileQuery;
// @ts-expect-error - a computed name is never part of the query a finder receives
const computedField = { fields: { profiles: ['openState'] } } satisfies ProfileQuery;
// @ts-expect-error - `interests.profile` is not a permitted path
const unpermittedPath = { fields: {}, include: ['interests.profile'] } satisfies ProfileQuery;

const widened: ResourceQuery = { fields: { profiles: ['displayName', 'openState'] } };
// @ts-expect-error - a query typed as any names at all is not a ProfileQuery until a guard reads it
const unguarded: ProfileQuery = widened;
const guarded: ProfileQuery = guardResourceQuery(widened, permits);

describe('PermittedResourceQuery over an as-const permit-list', () => {
  it('costs nothing at runtime', () => {
    void [unpermittedField, computedField, unpermittedPath, unguarded];
    expect(guardResourceQuery(asked, permits).fields.interests).toEqual(['interest']);
    expect(guarded.fields.profiles).toEqual(['displayName']);
  });
});
