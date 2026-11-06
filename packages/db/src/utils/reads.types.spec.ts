import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { defineReads } from './reads.js';

const placesTable = pgTable('places', { id: text('id').primaryKey(), featuredAt: timestamp('featured_at') });
const schema = { placesTable };

// The refusal sits in a function body: the type check is the test, and running it would throw.
const unknownColumn = (): void => {
  // @ts-expect-error - a column the table does not hold
  defineReads(schema, { placesTable: { nulls: { featured: 'last' } } });
};
const unknownPlacement = (): void => {
  // @ts-expect-error - a placement that is neither first nor last
  defineReads(schema, { placesTable: { nulls: { featuredAt: 'middle' } } });
};

describe('TableReads', () => {
  it('types a nulls placement by the table own columns and the two placements', () => {
    void [unknownColumn, unknownPlacement];
    expect(defineReads(schema, { placesTable: { nulls: { featuredAt: 'first' } } })).toBeDefined();
  });
});
