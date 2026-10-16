import { generateSQLiteDrizzleJson, generateSQLiteMigration } from 'drizzle-kit/api';
import { and, asc, inArray, isNull } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { FakeD1Database } from './d1.testing.js';
import { outboxTable } from './outbox-table.js';

let underlying: DatabaseSync;
let db: ReturnType<typeof drizzle>;

/** The steps of the plan SQLite picks for `query`, each as SQLite words it. */
function planOf(query: { toSQL(): { sql: string; params: unknown[] } }): string[] {
  const { sql, params } = query.toSQL();
  const rows = underlying.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(params as SQLInputValue[]));
  return rows.map((row) => String(row.detail));
}

beforeAll(async () => {
  underlying = new DatabaseSync(':memory:');
  // The table as the migration a consumer generates would create it, indexes included.
  for (const statement of await generateSQLiteMigration(
    await generateSQLiteDrizzleJson({}),
    await generateSQLiteDrizzleJson({ outboxTable }),
  )) {
    underlying.exec(statement);
  }
  db = drizzle(new FakeD1Database(underlying));

  // The shape a relay meets once it has run a while: a long tail of published rows, a backlog of a
  // type no relay publishes, and a few unpublished rows of the type one does.
  const occurredAt = (minute: number): string => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
  const insert = underlying.prepare(
    'INSERT INTO outbox (id, type, payload, occurred_at, published_at) VALUES (?, ?, ?, ?, ?)',
  );
  for (let i = 0; i < 5000; i++) {
    insert.run(`published-${i}`, 'a.happened', '{}', occurredAt(i), occurredAt(i + 1));
    insert.run(`unrelayed-${i}`, 'b.happened', '{}', occurredAt(i), null);
  }
  for (let i = 0; i < 20; i++) {
    insert.run(`pending-${i}`, 'a.happened', '{}', occurredAt(5000 + i), null);
  }
  underlying.exec('ANALYZE');
});

afterAll(() => {
  underlying?.close();
});

describe('outboxTable', () => {
  it('answers a relay of every type from the unpublished rows alone, already in occurrence order', () => {
    const plan = planOf(
      db
        .select()
        .from(outboxTable)
        .where(isNull(outboxTable.publishedAt))
        .orderBy(asc(outboxTable.occurredAt))
        .limit(100),
    );

    expect(plan.join('\n')).toContain('USING INDEX idx_outbox_unpublished_occurred_at');
    expect(plan.join('\n')).not.toContain('TEMP B-TREE');
  });

  it('answers a relay of one type from that type’s unpublished rows alone, already in occurrence order', () => {
    const plan = planOf(
      db
        .select()
        .from(outboxTable)
        .where(and(isNull(outboxTable.publishedAt), inArray(outboxTable.type, ['a.happened'])))
        .orderBy(asc(outboxTable.occurredAt))
        .limit(100),
    );

    expect(plan.join('\n')).toContain('USING INDEX idx_outbox_unpublished_type_occurred_at');
    expect(plan.join('\n')).not.toContain('TEMP B-TREE');
  });
});
