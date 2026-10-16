import { isNull } from 'drizzle-orm';
import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';

/**
 * The transactional-outbox table: an event staged in the same transaction as the aggregate write,
 * which a relay later publishes. `publishedAt` NULL means not yet published.
 */
export const outboxTable = pgTable(
  'outbox',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
  },
  // Both hold the unpublished rows alone, so a backlog of published rows never slows a relay. The
  // first answers a relay that publishes every type, the second one that publishes only some, each in
  // `occurredAt` order without a sort.
  (table) => [
    index('idx_outbox_unpublished_occurred_at').on(table.occurredAt).where(isNull(table.publishedAt)),
    index('idx_outbox_unpublished_type_occurred_at').on(table.type, table.occurredAt).where(isNull(table.publishedAt)),
  ],
);

/** A staged outbox row as the relay reads it back. */
export type OutboxRow = typeof outboxTable.$inferSelect;
