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
 * Resolves one handler family, recursively past a per-request child container - tsyringe's
 * `isRegistered` defaults to non-recursive, which would miss handlers `@injectable` registers on the
 * root while a transport hands this a child.
 *
 * @throws {@link Error} when nothing is registered under `token`, so a missing side-effect import of
 * the module that declares the handlers fails loudly here instead of silently wiring an empty bus.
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

/**
 * The composition root: resolves both handler families and wires a fresh {@link MessageBus} from what
 * each handler declares about itself, so a context holds no message -> handler table and adding a
 * handler is one file (Cosmic Ch13). Run per invocation and reused by every entrypoint - HTTP,
 * consumer, job - because the container it reads exists only per invocation.
 *
 * @param tokens - the token per family this context uses; omit a family the context does not have
 * @throws {@link Error} when `tokens` names a family with nothing registered under its token
 *
 * @example
 * ```ts
 * import './handlers/index.js';        // side effect only: loading it is what registers the handlers
 * const bus = bootstrap(container, { commandHandler: TOKENS.COMMAND_HANDLER });
 * ```
 */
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
      bus.onEvent(handler.event, [(event): Promise<void> => handler.handle(event)]); // onEvent appends, so each handler still lands
    }
  }

  return bus;
}
