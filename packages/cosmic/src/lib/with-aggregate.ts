import type { AggregateRoot } from './aggregate-root.js';
import type { IOutboxWriter } from './outbox-writer.js';
import type { IUnitOfWork } from './unit-of-work.js';

/** The save half of an aggregate repository - the minimum {@link withAggregate} constrains its caller's to. */
export interface IAggregateWriter<TAggregate> {
  save(aggregate: TAggregate): Promise<void>;
}

/**
 * Runs one command against one aggregate inside a single unit of work: produce the aggregate, save it,
 * then stage the events it raised - in that order.
 *
 * Staging is the step whose loss nothing local catches: the rows commit, the aggregate is correct, and
 * every projection fed by those events silently stops. Handwritten at each command, that ordering is
 * held by nothing but each author having retyped it.
 *
 * Both lookups are callbacks so this stays container-agnostic: `TRepositories` is whatever the driver's
 * {@link IUnitOfWork} hands back, a typed repository set as readily as a DI container.
 *
 * @param options.repository - picks the aggregate's repository out of the transaction's repository set
 * @param options.outbox - picks the outbox writer out of that same set
 * @param options.aggregate - produces the aggregate to save; a command acting on one that already exists
 *   loads and mutates it here, and one creating it returns a new instance
 * @returns the saved aggregate's id, which is what a command handler answers
 *
 * @example
 * ```ts
 * return withAggregate(this.uow, {
 *   repository: (tx) => tx.resolve<IClassAggregateRepository>(TOKENS.CLASS_AGGREGATE_REPOSITORY),
 *   outbox: (tx) => tx.resolve<IOutboxWriter>(TOKENS.OUTBOX_WRITER),
 *   aggregate: async (classes) => {
 *     const klass = await classes.load({ id: classId, orgId });
 *     if (!klass) throw new ClassNotFound();
 *     klass.assignTeacher(userId);
 *     return klass;
 *   },
 * });
 * ```
 */
export function withAggregate<
  TRepositories,
  TAggregate extends AggregateRoot<unknown>,
  TRepository extends IAggregateWriter<TAggregate>,
>(
  uow: IUnitOfWork<TRepositories>,
  options: {
    repository: (repositories: TRepositories) => TRepository;
    outbox: (repositories: TRepositories) => IOutboxWriter;
    aggregate: (repository: TRepository) => TAggregate | Promise<TAggregate>;
  },
): Promise<TAggregate['id']> {
  return uow.run(async (repositories) => {
    const repository = options.repository(repositories);
    const aggregate = await options.aggregate(repository);
    await repository.save(aggregate);
    await options.outbox(repositories).stage(aggregate.pullEvents());
    return aggregate.id;
  });
}
