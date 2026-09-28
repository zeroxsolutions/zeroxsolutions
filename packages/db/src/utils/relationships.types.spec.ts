import { relations } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import { permitsFor } from '@zeroxsolutions/query';
import { z } from 'zod';
import { relationshipsOf } from './relationships.js';

const regionsTable = pgTable('regions', { id: text('id').primaryKey() });
const placesTable = pgTable('places', { id: text('id').primaryKey(), regionId: text('region_id') });
const placesRelations = relations(placesTable, ({ one }) => ({
  region: one(regionsTable, { fields: [placesTable.regionId], references: [regionsTable.id] }),
}));
const schema = { regionsTable, placesTable, placesRelations };

const p = permitsFor(z.object({ name: z.string() }), { relationships: relationshipsOf(schema, 'placesTable') });
const ok = p.relationship('region', ['equals', 'in']);
// Each refusal sits in a function body: the type check is the test, and running either would throw.
const unknownName = (): void => {
  // @ts-expect-error - a name the schema declares no relation for
  p.relationship('country', ['equals']);
};
const unknownTable = (): void => {
  // @ts-expect-error - a key that is no table export
  relationshipsOf(schema, 'places');
};

describe('RelationshipsOf', () => {
  it('types exactly the relations the schema declares', () => {
    void [unknownName, unknownTable];
    expect(ok).toEqual({ region: expect.objectContaining({ operators: ['equals', 'in'] }) });
  });
});
