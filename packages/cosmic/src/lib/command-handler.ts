import type { DomainCommand } from './domain-command.js';
import type { MessageType } from './message-bus.js';

/**
 * Port: a command handler that declares the Command it handles, so `bootstrap` wires the bus from what
 * each handler says about itself rather than from a table it has to maintain. Distinct from
 * {@link CommandHandler}, the bare function `MessageBus.onCommand` takes - this is the class form a
 * DI container resolves.
 */
export interface ICommandHandler<
  TCommand extends DomainCommand = DomainCommand,
  TResult = unknown,
> {
  readonly command: MessageType<TCommand>;
  handle(command: TCommand): Promise<TResult>;
}
