import 'reflect-metadata';
import { container } from 'tsyringe';
import { describe, expect, it } from 'vitest';
import { bootstrap } from './bootstrap.js';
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

/**
 * A real container, not a fake: the tokens are resolved through tsyringe's own parent walk, and that
 * walk is what the wiring gets wrong when it is guessed rather than read.
 */
const rootContainer = () => container.createChildContainer();

const commandHandler = (record: unknown[]): ICommandHandler<CreateThing> => ({
  command: CreateThing,
  handle: async (command) => {
    record.push(command);
    return 'thing-1';
  },
});

const eventHandler = (record: unknown[]): IEventHandler<ThingCreated> => ({
  event: ThingCreated,
  handle: async (event) => {
    record.push(event);
  },
});

describe('bootstrap', () => {
  it('routes a command to the handler that declared it', async () => {
    const handled: unknown[] = [];
    const root = rootContainer();
    root.register(COMMAND_TOKEN, { useValue: commandHandler(handled) });

    const bus = bootstrap(root, { commandHandler: COMMAND_TOKEN });

    const command = new CreateThing();
    await expect(bus.send(command)).resolves.toBe('thing-1');
    expect(handled).toEqual([command]);
  });

  it('routes an event to the handler that declared it', async () => {
    const handled: unknown[] = [];
    const root = rootContainer();
    root.register(EVENT_TOKEN, { useValue: eventHandler(handled) });

    const bus = bootstrap(root, { eventHandler: EVENT_TOKEN });

    const event = new ThingCreated();
    await bus.publish(event);
    expect(handled).toEqual([event]);
  });

  it('wires both families from one call', async () => {
    const handled: unknown[] = [];
    const root = rootContainer();
    root.register(COMMAND_TOKEN, { useValue: commandHandler(handled) });
    root.register(EVENT_TOKEN, { useValue: eventHandler(handled) });

    const bus = bootstrap(root, {
      commandHandler: COMMAND_TOKEN,
      eventHandler: EVENT_TOKEN,
    });

    await bus.send(new CreateThing());
    await bus.publish(new ThingCreated());
    expect(handled).toHaveLength(2);
  });

  it('wires handlers the parent holds when handed a per-request child', async () => {
    // The arrangement every context actually has: `@injectable` registers on the root, the transport
    // builds a child per request and hands THAT here. tsyringe's `isRegistered` does not walk the
    // parent unless told to, so a guard that omits the flag skips every family - an empty bus, and
    // silent, because a completeness test resolving the token itself still finds the handler.
    const handled: unknown[] = [];
    const root = rootContainer();
    root.register(COMMAND_TOKEN, { useValue: commandHandler(handled) });

    const bus = bootstrap(root.createChildContainer(), {
      commandHandler: COMMAND_TOKEN,
    });

    await expect(bus.send(new CreateThing())).resolves.toBe('thing-1');
  });

  it('leaves a named-but-unregistered family empty instead of throwing', async () => {
    // The reason one function can serve both families: a context names the token it is about to use,
    // and `resolveAll` throws on a token nothing registered under. Drop the guard and this call takes
    // down every entrypoint in that context.
    const root = rootContainer();
    root.register(COMMAND_TOKEN, { useValue: commandHandler([]) });

    const bus = bootstrap(root, {
      commandHandler: COMMAND_TOKEN,
      eventHandler: EVENT_TOKEN,
    });

    await expect(bus.publish(new ThingCreated())).resolves.toBeUndefined();
  });
});
