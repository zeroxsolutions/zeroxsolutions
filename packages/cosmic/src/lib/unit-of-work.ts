/**
 * Port: run a unit of work inside one atomic transaction, exposing the aggregate repositories it needs.
 * Commits when `work` resolves, rolls back if it throws. The driver-specific implementation lives in
 * `@zeroxsolutions/db`; the domain and its handlers depend only on this port.
 *
 * @example
 * ```ts
 * await uow.run(async (tx) => {
 *   const klass = Class.create(ids.next());
 *   await tx.resolve<IClassAggregateRepository>(TOKENS.CLASS_AGGREGATE_REPOSITORY).save(klass);
 *   await tx.resolve<IOutboxWriter>(TOKENS.OUTBOX).stage(klass.pullEvents()); // both rows commit atomically
 * });
 * ```
 */
export interface IUnitOfWork<TRepositories> {
  run<T>(work: (repositories: TRepositories) => Promise<T>): Promise<T>;
}
