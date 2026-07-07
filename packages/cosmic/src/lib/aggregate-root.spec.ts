import { AggregateRoot } from './aggregate-root.js';
import { DomainEvent } from './domain-event.js';

class ThingOpened extends DomainEvent {
  readonly type = 'test.thing.opened';
}

class Thing extends AggregateRoot<string> {
  static open(id: string): Thing {
    const thing = new Thing(id);
    thing.raise(new ThingOpened());
    return thing;
  }
}

describe('AggregateRoot', () => {
  it('records raised events and drains them exactly once', () => {
    const thing = Thing.open('thing-1');

    const drained = thing.pullEvents();

    expect(drained).toHaveLength(1);
    expect(drained[0]).toBeInstanceOf(ThingOpened);
    expect(thing.pullEvents()).toEqual([]);
  });

  it('carries its identity from creation', () => {
    expect(Thing.open('thing-2').id).toBe('thing-2');
  });
});
