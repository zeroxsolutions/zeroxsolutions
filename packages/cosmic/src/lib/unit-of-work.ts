/**
 * Port: run a unit of work inside one atomic transaction, exposing the aggregate repositories it needs.
 * Commits when `work` resolves, rolls back if it throws. The driver-specific implementation lives in
 * `@zeroxsolutions/db`; the domain and its handlers depend only on this port.
 *
 * A write of ONE aggregate is the common case and has its own composition, {@link withAggregate}, which
 * owns the save-then-stage ordering; reach for `run` directly only where a transaction does something
 * else. Spelling that ordering out per command is what leaves it held by nothing.
 *
 * @example
 * ```ts
 * await uow.run(async (tx) => {
 *   await tx.resolve<IProjectionStore>(TOKENS.PROJECTIONS).rebuild(classId); // no aggregate, no events
 * });
 * ```
 */
export interface IUnitOfWork<TRepositories> {
  run<T>(work: (repositories: TRepositories) => Promise<T>): Promise<T>;
}
