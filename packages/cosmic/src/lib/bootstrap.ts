import type { DependencyContainer, InjectionToken } from 'tsyringe';
import type { ICommandHandler } from './command-handler.js';
import type { IEventHandler } from './event-handler.js';
import { MessageBus } from './message-bus.js';

/** The token each handler family self-registers under. An omitted family is simply not wired. */
export interface HandlerTokens {
  commandHandler?: InjectionToken<ICommandHandler>;
  eventHandler?: InjectionToken<IEventHandler>;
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
 * `isRegistered` is called **recursively on purpose**: `@injectable` registers on the root container
 * while a transport hands this a per-request child, and the non-recursive default answers `false` for
 * every one of those - wiring an empty bus that no completeness test resolving the token directly would
 * notice.
 *
 * Registering one handler at a time is enough on the event side: `onEvent` appends to that event's
 * existing list, so two handlers reacting to one event both land.
 *
 * @param scope - the per-invocation container the handlers registered themselves into
 * @param tokens - the token per family this context uses
 */
export function bootstrap(
  scope: DependencyContainer,
  tokens: HandlerTokens,
): MessageBus {
  const bus = new MessageBus();

  if (tokens.commandHandler && scope.isRegistered(tokens.commandHandler, true)) {
    for (const handler of scope.resolveAll(tokens.commandHandler)) {
      bus.onCommand(handler.command, (command) => handler.handle(command));
    }
  }

  if (tokens.eventHandler && scope.isRegistered(tokens.eventHandler, true)) {
    for (const handler of scope.resolveAll(tokens.eventHandler)) {
      bus.onEvent(handler.event, [(event) => handler.handle(event)]);
    }
  }

  return bus;
}
