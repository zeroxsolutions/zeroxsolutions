import type { DomainEvent } from './domain-event.js';
import type { MessageType } from './message-bus.js';

/**
 * Port: an event handler that declares the event it reacts to, the symmetric half of
 * {@link ICommandHandler}. `handle` returns nothing because an event fans out to zero-or-more handlers,
 * so no caller is waiting on a value.
 *
 * That same zero-or-more routing is why a missing registration here is silent: the bus permits an event
 * no handlers, and a consumer acks a message nobody took. A context that declares its events BECAUSE it
 * reacts to them carries a completeness test for that; the port cannot check it.
 */
export interface IEventHandler<TEvent extends DomainEvent = DomainEvent> {
  readonly event: MessageType<TEvent>;
  handle(event: TEvent): Promise<void>;
}
