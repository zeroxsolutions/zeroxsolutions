import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { v7 as uuidv7 } from 'uuid';

/**
 * The transactional-outbox table for D1/SQLite: an event staged in the same `batch()` as the
 * aggregate write, which a relay later publishes. `publishedAt` NULL means not yet published.
 *
 * SQLite has no native jsonb, so `payload` is the event serialized as text.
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
