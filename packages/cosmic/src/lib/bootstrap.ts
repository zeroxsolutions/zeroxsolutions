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
 * the second token and changes nothing else.
 *
 * **Naming a family with nothing registered under it is an error, not an empty bus.** Handlers self-
 * register as a side effect of loading the module they are declared in, so the usual cause is that the
 * module was never imported - and the caller that forgets it sits one file away from this one. Skipping
 * the family instead would make that a bus wired to nothing: every dispatch failing later with a message
 * about the message rather than about the wiring, and no test seeing it, because a completeness test
 * resolves the token itself and finds the handler that is there.
 *
 * `isRegistered` is called **recursively on purpose**: `@injectable` registers on the root container
 * while a transport hands this a per-request child, and the non-recursive default answers `false` for
 * every one of those.
 *
 * Registering one handler at a time is enough on the event side: `onEvent` appends to that event's
 * existing list, so two handlers reacting to one event both land.
 *
 * @param scope - the per-invocation container the handlers registered themselves into
 * @param tokens - the token per family this context uses; omit a family the context does not have
 * @throws {@link Error} when a named token has no registration to resolve
 */
function resolveFamily<Handler>(
  scope: DependencyContainer,
  token: InjectionToken<Handler>,
): Handler[] {
  if (!scope.isRegistered(token, true)) {
    throw new Error(
      `bootstrap: nothing is registered under "${String(token)}". A context names a family only when ` +
        'it has handlers in it, so the module declaring them was never imported.',
    );
  }
  return scope.resolveAll(token);
}

export function bootstrap(
  scope: DependencyContainer,
  tokens: HandlerTokens,
): MessageBus {
  const bus = new MessageBus();

  if (tokens.commandHandler) {
    for (const handler of resolveFamily(scope, tokens.commandHandler)) {
      bus.onCommand(handler.command, (command) => handler.handle(command));
    }
  }

  if (tokens.eventHandler) {
    for (const handler of resolveFamily(scope, tokens.eventHandler)) {
      bus.onEvent(handler.event, [(event) => handler.handle(event)]);
    }
  }

  return bus;
}
