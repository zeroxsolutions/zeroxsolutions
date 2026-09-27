import { integer as pgInteger, pgTable, primaryKey as pgPrimaryKey, text as pgText } from 'drizzle-orm/pg-core';
import {
  integer as sqliteInteger,
  primaryKey as sqlitePrimaryKey,
  sqliteTable,
  text as sqliteText,
} from 'drizzle-orm/sqlite-core';
import { totalOrder } from './total-order.js';

const pgPlaces = pgTable('places', { id: pgText('id').primaryKey(), name: pgText('name') });

// The key lists `day` first while the table lists `tripId` first, so an order read off the table's
// columns and one read off the key disagree.
const pgStops = pgTable(
  'stops',
  { tripId: pgText('trip_id').notNull(), day: pgInteger('day').notNull(), createdAt: pgText('created_at') },
  (table) => [pgPrimaryKey({ columns: [table.day, table.tripId] })],
);

const pgPlaceNotes = pgTable('place_notes', { placeId: pgText('place_id').primaryKey(), body: pgText('body') });

const pgLog = pgTable('log', { body: pgText('body') });

const sqlitePlaces = sqliteTable('places', { id: sqliteText('id').primaryKey(), name: sqliteText('name') });

const sqliteStops = sqliteTable(
  'stops',
  {
    tripId: sqliteText('trip_id').notNull(),
    day: sqliteInteger('day').notNull(),
    createdAt: sqliteText('created_at'),
  },
  (table) => [sqlitePrimaryKey({ columns: [table.day, table.tripId] })],
);

describe('totalOrder', () => {
  it('orders a read given no sort by the primary key alone', () => {
    expect(totalOrder(pgPlaces, undefined)).toEqual([{ field: 'id', direction: 'asc' }]);
    expect(totalOrder(pgPlaces, [])).toEqual([{ field: 'id', direction: 'asc' }]);
  });

  it('breaks a tie on a non-unique column with the primary key, after the caller order', () => {
    expect(totalOrder(pgPlaces, [{ field: 'name', direction: 'desc' }])).toEqual([
      { field: 'name', direction: 'desc' },
      { field: 'id', direction: 'asc' },
    ]);
  });

  it('keeps a key column the sort already names in its own place and direction', () => {
    expect(
      totalOrder(pgPlaces, [
        { field: 'id', direction: 'desc' },
        { field: 'name', direction: 'asc' },
      ]),
    ).toEqual([
      { field: 'id', direction: 'desc' },
      { field: 'name', direction: 'asc' },
    ]);
  });

  it('appends every column of a composite key, in the order the key declares them', () => {
    expect(totalOrder(pgStops, [{ field: 'createdAt', direction: 'desc' }])).toEqual([
      { field: 'createdAt', direction: 'desc' },
      { field: 'day', direction: 'asc' },
      { field: 'tripId', direction: 'asc' },
    ]);
  });

  it('appends only the key columns the sort does not name', () => {
    expect(totalOrder(pgStops, [{ field: 'tripId', direction: 'desc' }])).toEqual([
      { field: 'tripId', direction: 'desc' },
      { field: 'day', direction: 'asc' },
    ]);
  });

  it('names a key column by its property key, which is what buildOrderBy resolves', () => {
    expect(totalOrder(pgPlaceNotes, [{ field: 'body', direction: 'asc' }])).toEqual([
      { field: 'body', direction: 'asc' },
      { field: 'placeId', direction: 'asc' },
    ]);
  });

  it('leaves the sort as it is on a table with no primary key', () => {
    expect(totalOrder(pgLog, [{ field: 'body', direction: 'asc' }])).toEqual([{ field: 'body', direction: 'asc' }]);
    expect(totalOrder(pgLog, undefined)).toEqual([]);
  });

  it('reads the key off a SQLite table the same way', () => {
    expect(totalOrder(sqlitePlaces, [{ field: 'name', direction: 'asc' }])).toEqual([
      { field: 'name', direction: 'asc' },
      { field: 'id', direction: 'asc' },
    ]);
    expect(totalOrder(sqliteStops, undefined)).toEqual([
      { field: 'day', direction: 'asc' },
      { field: 'tripId', direction: 'asc' },
    ]);
  });
});
