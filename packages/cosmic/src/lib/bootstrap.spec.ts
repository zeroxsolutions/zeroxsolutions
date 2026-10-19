import 'reflect-metadata';
import { container, type DependencyContainer } from 'tsyringe';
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
const rootContainer = (): DependencyContainer => container.createChildContainer();

const commandHandler = (record: unknown[]): ICommandHandler<CreateThing> => ({
  command: CreateThing,
  handle: async (command): Promise<string> => {
    record.push(command);
    return 'thing-1';
  },
});

const eventHandler = (record: unknown[]): IEventHandler<ThingCreated> => ({
  event: ThingCreated,
  handle: async (event): Promise<void> => {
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
    // Every context's real shape: `@injectable` registers on the root while a transport hands this a
    // per-request child - `isRegistered`'s recursive flag is what still finds the handler there.
    const handled: unknown[] = [];
    const root = rootContainer();
    root.register(COMMAND_TOKEN, { useValue: commandHandler(handled) });

    const bus = bootstrap(root.createChildContainer(), {
      commandHandler: COMMAND_TOKEN,
    });

    await expect(bus.send(new CreateThing())).resolves.toBe('thing-1');
  });

  it('names the empty family rather than wiring a bus to nothing', () => {
    // Handlers register as a side effect of loading their module; skip the family silently instead
    // and every dispatch fails later complaining about the message, never about the missing import.
    const root = rootContainer();
    root.register(COMMAND_TOKEN, { useValue: commandHandler([]) });

    expect(() => bootstrap(root, { commandHandler: COMMAND_TOKEN, eventHandler: EVENT_TOKEN })).toThrow(
      /nothing is registered under "ctx.eventHandler"/,
    );
  });
});
