import type { ICommandHandler } from './command-handler.js';
import type { IEventHandler } from './event-handler.js';
import { MessageBus } from './message-bus.js';

/**
 * Port: the container {@link bootstrap} reads its handlers out of. Declared structurally so a DI
 * container satisfies it as it stands - this package names no container, exactly as {@link ICommandHandler}
 * says the container belongs to the consuming context.
 */
export interface IHandlerRegistry {
  isRegistered(token: string): boolean;
  resolveAll<T>(token: string): T[];
}

/** The token each handler family self-registers under. An omitted family is simply not wired. */
export interface HandlerTokens {
  commandHandler?: string;
  eventHandler?: string;
}

/**
 * The composition root: resolves both handler families and wires a fresh {@link MessageBus} from what
 * each handler declares about itself, so a context holds no message -> handler table and adding a
 * handler is one file (Cosmic Ch13). Run per invocation and reused by every entrypoint - HTTP,
 * consumer, job - because the container it reads exists only per invocation.
 *
 * **Both families, one call.** A context that starts with commands and later reacts to an event names
 * the second token and changes nothing else. The guard is what allows that: `resolveAll` on a token
 * nothing has registered under **throws**, so a family named before its first handler exists would
 * otherwise take down every route in the context rather than simply being empty. A family that goes
 * empty by losing a decorator is caught by the context's bootstrap completeness test, which is where
 * that check belongs - it can name the missing message, and this cannot.
 *
 * Registering one handler at a time is enough on the event side: `onEvent` appends to that event's
 * existing list, so two handlers reacting to one event both land.
 *
 * @param registry - the per-invocation container the handlers registered themselves into
 * @param tokens - the token per family this context uses
 */
export function bootstrap(
  registry: IHandlerRegistry,
  tokens: HandlerTokens,
): MessageBus {
  const bus = new MessageBus();

  if (tokens.commandHandler && registry.isRegistered(tokens.commandHandler)) {
    for (const handler of registry.resolveAll<ICommandHandler>(tokens.commandHandler)) {
      bus.onCommand(handler.command, (command) => handler.handle(command));
    }
  }

  if (tokens.eventHandler && registry.isRegistered(tokens.eventHandler)) {
    for (const handler of registry.resolveAll<IEventHandler>(tokens.eventHandler)) {
      bus.onEvent(handler.event, [(event) => handler.handle(event)]);
    }
  }

  return bus;
}
