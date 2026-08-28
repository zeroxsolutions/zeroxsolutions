import { DomainCommand } from './domain-command.js';
import { DomainEvent } from './domain-event.js';
import { MessageBus } from './message-bus.js';

class CreateThing extends DomainCommand {
  constructor(readonly name: string) {
    super();
  }
}

class ThingCreated extends DomainEvent {
  readonly type = 'test.thing.created';
  constructor(readonly name: string) {
    super();
  }
}

describe('MessageBus', () => {
  it('routes a command to its single handler and returns the result', async () => {
    const bus = new MessageBus();
    bus.onCommand(CreateThing, async (command) => `made:${command.name}`);

    await expect(bus.send(new CreateThing('a'))).resolves.toBe('made:a');
  });

  it('throws when a command has no handler', async () => {
    const bus = new MessageBus();

    await expect(bus.send(new CreateThing('a'))).rejects.toThrow(/No handler/);
  });

  it('rejects a second handler for the same command', () => {
    const bus = new MessageBus();
    bus.onCommand(CreateThing, async () => 1);

    expect(() => bus.onCommand(CreateThing, async () => 2)).toThrow(/already has a handler/);
  });

  it('fans an event out to every registered handler, in order', async () => {
    const bus = new MessageBus();
    const seen: string[] = [];
    bus.onEvent(ThingCreated, [
      async (event): Promise<void> => {
        seen.push(`h1:${event.name}`);
      },
      async (event): Promise<void> => {
        seen.push(`h2:${event.name}`);
      },
    ]);

    await bus.publish(new ThingCreated('x'));

    expect(seen).toEqual(['h1:x', 'h2:x']);
  });

  it('publishing an event with no handlers is a no-op', async () => {
    const bus = new MessageBus();

    await expect(bus.publish(new ThingCreated('x'))).resolves.toBeUndefined();
  });
});
