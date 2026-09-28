import { relations } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import { relationshipsOf } from './relationships.js';

const regionsTable = pgTable('regions', { id: text('id').primaryKey() });
const placesTable = pgTable('places', { id: text('id').primaryKey(), regionId: text('region_id') });
const costsTable = pgTable('place_costs', { id: text('id').primaryKey(), placeId: text('place_id') });
const logTable = pgTable('log', { id: text('id').primaryKey() });

const placesRelations = relations(placesTable, ({ one, many }) => ({
  region: one(regionsTable, { fields: [placesTable.regionId], references: [regionsTable.id] }),
  costs: many(costsTable),
}));
const costsRelations = relations(costsTable, ({ one }) => ({
  place: one(placesTable, { fields: [costsTable.placeId], references: [placesTable.id] }),
}));

const schema = { regionsTable, placesTable, costsTable, logTable, placesRelations, costsRelations };

describe('relationshipsOf', () => {
  it('names every relation the schema declares on the table, and nothing else', () => {
    expect(relationshipsOf(schema, 'placesTable')).toEqual({ region: {}, costs: {} });
  });

  it('answers an empty map for a table with no relations', () => {
    expect(relationshipsOf(schema, 'logTable')).toEqual({});
  });

  it('refuses a key that is no table export, naming the key', () => {
    // the SQL name, which is not the export name the schema is keyed by
    expect(() => relationshipsOf(schema, 'places' as never)).toThrow('"places" is no table export of the schema.');
  });
});
