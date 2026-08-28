import type { DomainEvent } from '@zeroxsolutions/cosmic';
import type { BatchItem } from 'drizzle-orm/batch';
import { asc, inArray, isNull } from 'drizzle-orm';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { outboxTable, type OutboxRow } from './outbox-table.js';
import type { WriteCollector } from './unit-of-work.js';

/**
 * Data access for the D1 transactional outbox. Construct with a run's {@link WriteCollector} to
 * enlist `stage` in that batch, or without one to have it execute immediately; `pullUnpublished`
 * and `markPublished` always execute immediately, since the relay runs outside a unit-of-work.
 */
export class DrizzleOutbox {
  constructor(
    private readonly db: DrizzleD1Database,
    private readonly collector?: WriteCollector,
  ) {}

  /** Stage events for the relay to publish; a no-op for an empty list, which touches no collector. */
  async stage(events: DomainEvent[]): Promise<void> {
    if (events.length === 0) return;
    const statement = this.db
      .insert(outboxTable)
      .values(
        events.map((event) => ({
          type: event.type,
          payload: JSON.stringify(event),
        })),
      );
    if (this.collector) {
      this.collector.push(statement as BatchItem<'sqlite'>);
      return;
    }
    await statement;
  }

  /** Read up to `limit` unpublished rows in `occurredAt` order for the relay to publish. */
  pullUnpublished(limit: number): Promise<OutboxRow[]> {
    return this.db
      .select()
      .from(outboxTable)
      .where(isNull(outboxTable.publishedAt))
      .orderBy(asc(outboxTable.occurredAt))
      .limit(limit);
  }

  /** Mark the given rows as published at `publishedAt` so subsequent pulls skip them. No-op for empty ids. */
  async markPublished(ids: string[], publishedAt: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.db
      .update(outboxTable)
      .set({ publishedAt: publishedAt.toISOString() })
      .where(inArray(outboxTable.id, ids));
  }
}
