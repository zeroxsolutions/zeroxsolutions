import { describe, expect, it } from 'vitest';
import { bootstrap, type IHandlerRegistry } from './bootstrap.js';
import { DomainCommand } from './domain-command.js';
import { DomainEvent } from './domain-event.js';
import type { ICommandHandler } from './command-handler.js';
import type { IEventHandler } from './event-handler.js';

class CreateThing extends DomainCommand {}
class ThingCreated extends DomainEvent {
  readonly type = 'test.thing.created';
}

const COMMAND_TOKEN = 'ctx.commandHandler';
const EVENT_TOKEN = 'ctx.eventHandler';

/** A registry holding what a container would, so the assertion is about the wiring, not about tsyringe. */
function registryOf(registered: Record<string, unknown[]>): IHandlerRegistry {
  return {
    isRegistered: (token) => token in registered,
    // Matches the container it stands in for: resolving a token nothing registered under throws.
    resolveAll: <T,>(token: string): T[] => {
      const found = registered[token];
      if (!found) throw new Error(`Attempted to resolve unregistered dependency token: "${token}"`);
      return found as T[];
    },
  };
}

describe('bootstrap', () => {
  it('routes a command to the handler that declared it', async () => {
    const handled: DomainCommand[] = [];
    const handler: ICommandHandler<CreateThing> = {
      command: CreateThing,
      handle: async (command) => {
        handled.push(command);
        return 'thing-1';
      },
    };
    const bus = bootstrap(registryOf({ [COMMAND_TOKEN]: [handler] }), {
      commandHandler: COMMAND_TOKEN,
    });

    const command = new CreateThing();
    await expect(bus.send(command)).resolves.toBe('thing-1');
    expect(handled).toEqual([command]);
  });

  it('routes an event to the handler that declared it', async () => {
    const handled: DomainEvent[] = [];
    const handler: IEventHandler<ThingCreated> = {
      event: ThingCreated,
      handle: async (event) => {
        handled.push(event);
      },
    };
    const bus = bootstrap(registryOf({ [EVENT_TOKEN]: [handler] }), {
      eventHandler: EVENT_TOKEN,
    });

    const event = new ThingCreated();
    await bus.publish(event);
    expect(handled).toEqual([event]);
  });

  it('wires both families from one call', async () => {
    const seen: string[] = [];
    const bus = bootstrap(
      registryOf({
        [COMMAND_TOKEN]: [
          { command: CreateThing, handle: async () => void seen.push('command') },
        ],
        [EVENT_TOKEN]: [
          { event: ThingCreated, handle: async () => void seen.push('event') },
        ],
      }),
      { commandHandler: COMMAND_TOKEN, eventHandler: EVENT_TOKEN },
    );

    await bus.send(new CreateThing());
    await bus.publish(new ThingCreated());
    expect(seen).toEqual(['command', 'event']);
  });

  it('leaves a named-but-unregistered family empty instead of throwing', async () => {
    // The reason one function can serve both families: a context names the token it is about to use,
    // and `resolveAll` throws on a token nothing registered under. Drop the `isRegistered` guard and
    // this call takes down every entrypoint in that context.
    const bus = bootstrap(registryOf({ [COMMAND_TOKEN]: [] }), {
      commandHandler: COMMAND_TOKEN,
      eventHandler: EVENT_TOKEN,
    });

    await expect(bus.publish(new ThingCreated())).resolves.toBeUndefined();
  });
});
