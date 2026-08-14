import type { DomainCommand } from './domain-command.js';
import type { MessageType } from './message-bus.js';

/**
 * Port: a command handler that declares the Command it handles, so a bootstrap wires the bus from what
 * each handler says about itself rather than from a table it has to maintain. Distinct from
 * `CommandHandler`, which is the bare function `MessageBus.onCommand` takes - this is the class form a
 * container resolves, and `command` is what lets the bootstrap pair the two without naming either.
 *
 * The registration token and the DI container belong to the consuming context; only the shape is shared.
 */
export interface ICommandHandler<
  TCommand extends DomainCommand = DomainCommand,
  TResult = unknown,
> {
  readonly command: MessageType<TCommand>;
  handle(command: TCommand): Promise<TResult>;
}
