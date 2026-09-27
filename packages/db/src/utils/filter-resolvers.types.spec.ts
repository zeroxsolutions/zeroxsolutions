import type { SQL } from 'drizzle-orm';
import { sql } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import type { FilterResolvers } from './filter.js';

const places = pgTable('places', { id: text('id').primaryKey(), name: text('name') });
const permits = {
  filterable: {
    name: { operators: ['equals'] },
    'openState.status': { operators: ['equals'] },
    activities: { operators: ['in'] },
  },
} as const;

const ok = {
  'openState.status': (): SQL => sql`true`,
  activities: (): SQL => sql`true`,
} satisfies FilterResolvers<typeof places, typeof permits>;
// @ts-expect-error - a permitted path no column holds needs its resolver
const missing = { activities: (): SQL => sql`true` } satisfies FilterResolvers<typeof places, typeof permits>;
// @ts-expect-error - a resolver for a path the permit list does not grant
const extra = { ...ok, province: (): SQL => sql`true` } satisfies FilterResolvers<typeof places, typeof permits>;

describe('FilterResolvers', () => {
  it('costs nothing at runtime', () => {
    void [places, permits, ok, missing, extra];
    expect(true).toBe(true);
  });
});
