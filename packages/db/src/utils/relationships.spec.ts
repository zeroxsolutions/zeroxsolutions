import { relations } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import { relationsOf } from './relationships.js';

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

describe('relationsOf', () => {
  it('names every relation the schema declares on the table, each with the type and key it reaches', () => {
    const relations = relationsOf(schema, 'placesTable');
    expect(Object.keys(relations)).toEqual(['region', 'costs']);
    expect(relations.region).toMatchObject({ type: 'regions', primaryKey: ['id'] });
    expect(relations.costs).toMatchObject({ type: 'place_costs', primaryKey: ['id'] });
  });

  it('walks into the relations of the table a relation reaches, back to where it started', () => {
    expect(relationsOf(schema, 'placesTable').costs.relations['place']?.relations['region']?.type).toBe('regions');
  });

  it('answers an empty map for a table with no relations', () => {
    expect(relationsOf(schema, 'logTable')).toEqual({});
  });

  it('refuses a key that is no table export, naming the key', () => {
    // the SQL name, which is not the export name the schema is keyed by
    expect(() => relationsOf(schema, 'places' as never)).toThrow('"places" is no table export of the schema.');
  });
});
