import type { DomainCommand } from './domain-command.js';
import type { DomainEvent } from './domain-event.js';

/** Handles one command and returns its result (e.g. the new aggregate's id). */
export type CommandHandler<TCommand extends DomainCommand = DomainCommand> = (command: TCommand) => Promise<unknown>;

/** Reacts to a domain event; side-effecting, returns nothing. */
export type EventHandler<TEvent extends DomainEvent = DomainEvent> = (event: TEvent) => Promise<void>;

/** The class of a message, as the bus keys its routing table - what a handler names to declare itself. */
export type MessageType<TMessage> = abstract new (...args: never[]) => TMessage;

/**
 * The application core (Cosmic Ch9): the transport builds a DomainCommand and hands it to the bus, which routes
 * a command to its single handler (`send`) and an event to all its handlers (`publish`). Composed per Worker
 * invocation by the bootstrap; handlers are plain functions, no DI container.
 *
 * @example
 * ```ts
 * const bus = new MessageBus();
 * bus.onCommand(CreateClass, async (cmd) => newId);
 * bus.onEvent(ClassCreated, [async (evt) => { }]);
 * const id = await bus.send(new CreateClass('Algebra I', actorId)); // routed to the one handler
 * ```
 */
export class MessageBus {
  readonly #commandHandlers = new Map<MessageType<DomainCommand>, CommandHandler>();
  readonly #eventHandlers = new Map<MessageType<DomainEvent>, EventHandler[]>();

  onCommand<TCommand extends DomainCommand>(type: MessageType<TCommand>, handler: CommandHandler<TCommand>): void {
    if (this.#commandHandlers.has(type)) {
      throw new Error(`Command ${type.name} already has a handler registered`);
    }
    this.#commandHandlers.set(type, handler as CommandHandler);
  }

  onEvent<TEvent extends DomainEvent>(type: MessageType<TEvent>, handlers: EventHandler<TEvent>[]): void {
    const existing = this.#eventHandlers.get(type) ?? [];
    this.#eventHandlers.set(type, [...existing, ...(handlers as EventHandler[])]);
  }

  async send<TCommand extends DomainCommand>(command: TCommand): Promise<unknown> {
    const handler = this.#commandHandlers.get(command.constructor as MessageType<DomainCommand>);
    if (!handler) {
      throw new Error(`No handler registered for command ${command.constructor.name}`);
    }
    return handler(command);
  }

  async publish(event: DomainEvent): Promise<void> {
    const handlers = this.#eventHandlers.get(event.constructor as MessageType<DomainEvent>) ?? [];
    for (const handler of handlers) {
      await handler(event);
    }
  }
}
