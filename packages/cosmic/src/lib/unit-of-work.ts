/**
 * Port: run a unit of work inside one atomic transaction, exposing the aggregate repositories it needs.
 * Commits when `work` resolves, rolls back if it throws. The driver-specific implementation lives in
 * `@zeroxsolutions/db`; the domain and its handlers depend only on this port.
 */
export interface IUnitOfWork<TRepositories> {
  run<T>(work: (repositories: TRepositories) => Promise<T>): Promise<T>;
}
