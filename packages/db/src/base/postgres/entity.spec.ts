import { pgTable, text } from 'drizzle-orm/pg-core';
import { CONTAINER_TIMEOUT_MS, type DisposablePostgres, startDisposablePostgres } from '../../testing/index.js';
import { POSTGRES_IMAGE } from '../../testing/postgres-image.js';
import { outboxTable } from './outbox-table.js';
import { idColumn, timestamps } from './entity.js';

const notes = pgTable('notes', { id: idColumn, body: text('body'), ...timestamps });
const schema = { notes, outboxTable };

let database: DisposablePostgres<typeof schema>;

beforeAll(async () => {
  database = await startDisposablePostgres(schema, POSTGRES_IMAGE);
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await database?.stop();
});

/**
 * Read off the running server rather than off the column definitions: what the definitions produce
 * is the whole question, and `timestamp` versus `timestamptz` is a difference no TypeScript type
 * shows - both infer `Date`.
 */
async function dataTypeOf(table: string, column: string): Promise<string | undefined> {
  const {
    rows: [row],
  } = await database.db.execute<{ data_type: string }>(
    `select data_type from information_schema.columns where table_name = '${table}' and column_name = '${column}'`,
  );
  return row?.data_type;
}

describe('the audit columns every table carries', () => {
  it.each(['created_at', 'updated_at', 'deleted_at'])('stores %s as an instant, not a wall clock', async (column) => {
    // A naked `timestamp` is lossless only while every writer happens to be UTC. The column type is
    // what carries that forward, and nothing else does.
    await expect(dataTypeOf('notes', column)).resolves.toBe('timestamp with time zone');
  });
});

describe('the outbox columns the relay reads', () => {
  it.each(['occurred_at', 'published_at'])('stores %s as an instant, not a wall clock', async (column) => {
    await expect(dataTypeOf('outbox', column)).resolves.toBe('timestamp with time zone');
  });
});
