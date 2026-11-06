import { pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { defineReads } from './reads.js';

const placesTable = pgTable('places', { id: text('id').primaryKey(), featuredAt: timestamp('featured_at') });
const schema = { placesTable };

describe('defineReads', () => {
  it('takes a nulls placement for a column the table holds', () => {
    expect(defineReads(schema, { placesTable: { nulls: { featuredAt: 'last' } } })).toEqual({
      placesTable: { nulls: { featuredAt: 'last' } },
    });
  });

  it('refuses a nulls placement for a column the table does not hold, naming both', () => {
    const reads = { placesTable: { nulls: { featured: 'last' } } } as never;
    expect(() => defineReads(schema, reads)).toThrow('"placesTable" holds no column "featured" to place NULLs for.');
  });
});
