import { describe, expect, it } from 'vitest';
import { AggregateRoot } from './aggregate-root.js';
import { DomainEvent } from './domain-event.js';
import type { IOutboxWriter } from './outbox-writer.js';
import type { IUnitOfWork } from './unit-of-work.js';
import { type IAggregateWriter, withAggregate } from './with-aggregate.js';

class ThingRenamed extends DomainEvent {
  readonly type = 'test.thing.renamed';
}

class Thing extends AggregateRoot<string> {
  static create(id: string): Thing {
    const thing = new Thing(id);
    thing.raise(new ThingRenamed());
    return thing;
  }
}

/**
 * The repository set is a plain object, not a DI container - which is the claim under test as much as
 * the ordering: `TRepositories` is whatever the driver hands back, and this composition must not care.
 */
interface IThingAggregateRepository extends IAggregateWriter<Thing> {
  load(id: string): Promise<Thing | null>;
}

interface Repositories {
  things: IThingAggregateRepository;
  outbox: IOutboxWriter;
}

const trace = (): { steps: string[]; repositories: Repositories } => {
  const steps: string[] = [];
  return {
    steps,
    repositories: {
      things: {
        load: async (id): Promise<Thing> => {
          steps.push(`load:${id}`);
          return Thing.create(id);
        },
        save: async (): Promise<void> => {
          steps.push('save');
        },
      },
      outbox: {
        stage: async (events): Promise<void> => {
          steps.push(`stage:${events.length}`);
        },
      },
    },
  };
};

const unitOfWork = (repositories: Repositories): IUnitOfWork<Repositories> => ({
  run: (work) => work(repositories),
});

const run = (repositories: Repositories, produce: () => Thing): Promise<string> =>
  withAggregate(unitOfWork(repositories), {
    repository: (r) => r.things,
    outbox: (r) => r.outbox,
    aggregate: produce,
  });

describe('withAggregate', () => {
  it('saves before it stages', async () => {
    const { steps, repositories } = trace();
    await run(repositories, () => Thing.create('thing-1'));
    expect(steps).toEqual(['save', 'stage:1']);
  });

  it('stages the events the aggregate raised and leaves it drained', async () => {
    const { steps, repositories } = trace();
    const thing = Thing.create('thing-1');
    await run(repositories, () => thing);
    expect(steps).toEqual(['save', 'stage:1']);
    expect(thing.pullEvents()).toEqual([]);
  });

  it('answers the aggregate id, which is what a command handler returns', async () => {
    const { repositories } = trace();
    await expect(run(repositories, () => Thing.create('thing-7'))).resolves.toBe('thing-7');
  });

  it('hands the aggregate callback the repository the lookup returned, load half included', async () => {
    const { steps, repositories } = trace();
    await withAggregate(unitOfWork(repositories), {
      repository: (r) => r.things,
      outbox: (r) => r.outbox,
      // the load-and-mutate shape the doc comment teaches; typed as the save half alone it stops compiling
      aggregate: async (things) => (await things.load('thing-3')) ?? Thing.create('thing-3'),
    });
    expect(steps).toEqual(['load:thing-3', 'save', 'stage:1']);
  });

  it('stages nothing when producing the aggregate throws', async () => {
    const { steps, repositories } = trace();
    await expect(
      run(repositories, () => {
        throw new Error('not found');
      }),
    ).rejects.toThrow('not found');
    expect(steps).toEqual([]);
  });
});
