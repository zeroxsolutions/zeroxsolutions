import type { DomainEvent } from './domain-event.js';

/**
 * Port: stage domain events into the write's OWN transaction, so the aggregate rows and the events
 * commit together. Named for the half it exposes - a handler stages and never drains, while the relay
 * that publishes needs `pullUnpublished`/`markPublished` and holds a different, wider seam.
 *
 * The driver implementation lives in `@zeroxsolutions/db`, the same split as {@link IUnitOfWork}; the
 * domain and its handlers depend only on this port.
 *
 * @example
 * ```ts
 * await tx.resolve<IOutboxWriter>(TOKENS.OUTBOX).stage(klass.pullEvents()); // both rows commit atomically
 * ```
 */
export interface IOutboxWriter {
  stage(events: DomainEvent[]): Promise<void>;
}
