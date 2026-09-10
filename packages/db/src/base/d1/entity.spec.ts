import { drizzle, type DrizzleD1Database } from 'drizzle-orm/d1';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { DatabaseSync } from 'node:sqlite';
import { FakeD1Database } from './d1.testing.js';
import { idColumn, timestamps } from './entity.js';
import { outboxTable } from './outbox-table.js';
import { DrizzleOutbox } from './outbox.js';
import { BaseRepository } from './repository.js';

const notes = sqliteTable('notes', { id: idColumn, body: text('body'), ...timestamps });

class NoteRepository extends BaseRepository<typeof notes> {
  constructor(db: DrizzleD1Database) {
    super(db, notes);
  }
}

/**
 * What `new Date().toISOString()` produces and nothing else does: a UTC instant to the millisecond,
 * ending in `Z`. A local-time string reaches the same TEXT column without complaint, so this shape
 * is the only thing standing between the column and a value nobody can order or compare.
 */
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function setupDatabase(): DrizzleD1Database {
  const underlying = new DatabaseSync(':memory:');
  underlying.exec(`
    CREATE TABLE notes (
      id TEXT PRIMARY KEY,
      body TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE outbox (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      payload TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      published_at TEXT
    );
  `);
  return drizzle(new FakeD1Database(underlying) as never);
}

describe('the audit columns every table carries', () => {
  it('writes created_at and updated_at as a UTC instant', async () => {
    const db = setupDatabase();

    await db.insert(notes).values({ body: 'written through the defaults' });

    const [row] = await db.select().from(notes);
    expect(row?.createdAt).toMatch(ISO_UTC);
    expect(row?.updatedAt).toMatch(ISO_UTC);
  });

  it('writes deleted_at as a UTC instant when the repository soft-deletes', async () => {
    // Through the repository rather than a hand-written update: `softDelete` is the only thing that
    // writes this column, so it is the write path the guarantee actually rests on.
    const db = setupDatabase();
    const repository = new NoteRepository(db);
    await db.insert(notes).values({ body: 'about to go' });
    const [inserted] = await db.select().from(notes);

    await repository.softDeleteById(inserted?.id as never);

    const [row] = await db.select().from(notes);
    expect(row?.deletedAt).toMatch(ISO_UTC);
  });
});

describe('the outbox columns the relay reads', () => {
  it('writes occurred_at as a UTC instant when an event is staged', async () => {
    const db = setupDatabase();

    await new DrizzleOutbox(db).stage([{ type: 'note.created' } as never]);

    const [row] = await db.select().from(outboxTable);
    expect(row?.occurredAt).toMatch(ISO_UTC);
  });

  it('writes published_at as a UTC instant when the relay marks a row', async () => {
    const db = setupDatabase();
    const outbox = new DrizzleOutbox(db);
    await outbox.stage([{ type: 'note.created' } as never]);
    const [staged] = await db.select().from(outboxTable);

    await outbox.markPublished([staged?.id as string], new Date());

    const [row] = await db.select().from(outboxTable);
    expect(row?.publishedAt).toMatch(ISO_UTC);
  });
});
