import type { DomainEvent } from '@zeroxsolutions/cosmic';
import { asc, inArray, isNull } from 'drizzle-orm';
import type { Executor } from './repository.js';
import { outboxTable, type OutboxRow } from './outbox-table.js';

/**
 * Data access for the transactional outbox. `stage` writes events through whatever executor it was
 * constructed with, so passing the aggregate write's transaction is what makes the two commit together;
 * `pullUnpublished` and `markPublished` are the relay's read-then-acknowledge side.
 */
export class DrizzleOutbox {
  constructor(private readonly executor: Executor) {}

  async stage(events: DomainEvent[]): Promise<void> {
    if (events.length === 0) return;
    await this.executor
      .insert(outboxTable)
      .values(events.map((event) => ({ type: event.type, payload: event })));
  }

  pullUnpublished(limit: number): Promise<OutboxRow[]> {
    return this.executor
      .select()
      .from(outboxTable)
      .where(isNull(outboxTable.publishedAt))
      .orderBy(asc(outboxTable.occurredAt))
      .limit(limit);
  }

  async markPublished(ids: string[], publishedAt: Date): Promise<void> {
    if (ids.length === 0) return;
    await this.executor.update(outboxTable).set({ publishedAt }).where(inArray(outboxTable.id, ids));
  }
}
