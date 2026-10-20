import type { IUnitOfWork } from '@zeroxsolutions/cosmic';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { Transaction } from './repository.js';

/**
 * The `postgres-js` unit of work: runs a piece of work inside one `db.transaction`, handing it whatever
 * `makeRepositories` binds to that transaction. Commits when the work resolves, rolls back if it throws.
 * Implements the driver-agnostic {@link IUnitOfWork} port from `@zeroxsolutions/cosmic`.
 */
export class DrizzleUnitOfWork<
  TSchema extends Record<string, unknown>,
  TRepositories,
> implements IUnitOfWork<TRepositories> {
  constructor(
    private readonly db: PostgresJsDatabase<TSchema>,
    private readonly makeRepositories: (tx: Transaction<TSchema>) => TRepositories,
  ) {}

  run<T>(work: (repositories: TRepositories) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(this.makeRepositories(tx)));
  }
}
