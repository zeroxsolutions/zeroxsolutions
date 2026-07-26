import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { v7 as uuidv7 } from 'uuid';

/**
 * The transactional-outbox table for D1/SQLite. A domain event is staged here inside the same D1
 * `batch()` as the aggregate write, and a relay later publishes unsent rows to a Cloudflare Queue.
 * `publishedAt` NULL means not yet published.
 *
 * SQLite has no native jsonb, so `payload` is the event serialized as text. The id is a uuid v7
 * generated app-side via `$defaultFn` (time-ordered for index locality, mirroring the Postgres
 * variant); timestamps are ISO 8601 text to match the D1 `baseTable` convention.
 */
export const outboxTable = sqliteTable(
  'outbox',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    type: text('type').notNull(),
    payload: text('payload').notNull(),
    occurredAt: text('occurred_at')
      .notNull()
      .$defaultFn(() => new Date().toISOString()),
    publishedAt: text('published_at'),
  },
  (table) => [index('idx_outbox_published_at').on(table.publishedAt)],
);

/** A staged outbox row as the relay reads it back. `payload` is the event serialized as JSON text. */
export type OutboxRow = typeof outboxTable.$inferSelect;
