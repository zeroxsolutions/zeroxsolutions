import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';

/**
 * The transactional-outbox table: a domain event is staged here inside the same transaction as the aggregate
 * write, and a relay later publishes unsent rows to the queue. `published_at` NULL means not yet published.
 */
export const outboxTable = pgTable(
  'outbox',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
    occurredAt: timestamp('occurred_at').notNull().defaultNow(),
    publishedAt: timestamp('published_at'),
  },
  (table) => [index('idx_outbox_published_at').on(table.publishedAt)],
);

/** A staged outbox row as the relay reads it back. */
export type OutboxRow = typeof outboxTable.$inferSelect;
