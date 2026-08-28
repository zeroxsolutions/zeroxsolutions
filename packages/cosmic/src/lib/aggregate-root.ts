import { Entity } from './entity.js';
import type { DomainEvent } from './domain-event.js';

/**
 * The consistency boundary of a write: it holds its identity from creation, enforces its own invariants,
 * and records the domain events it raises. `pullEvents` drains the recorded events for the unit of work to
 * stage (into the outbox) and the bus to dispatch.
 *
 * @example
 * ```ts
 * class Class extends AggregateRoot<string> {
 *   static create(id: string): Class {
 *     const klass = new Class(id);
 *     klass.raise(new ClassCreated(id)); // recorded; drained later by pullEvents()
 *     return klass;
 *   }
 * }
 * ```
 */
export abstract class AggregateRoot<TId> extends Entity<TId> {
  #events: DomainEvent[] = [];

  protected raise(event: DomainEvent): void {
    this.#events.push(event);
  }

  pullEvents(): DomainEvent[] {
    const drained = this.#events;
    this.#events = [];
    return drained;
  }
}
