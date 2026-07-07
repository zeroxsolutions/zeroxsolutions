import type { IUnitOfWork } from '@zeroxsolutions/cosmic';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type { Transaction } from './repository.js';

/**
 * The `postgres-js` unit of work: runs a piece of work inside one `db.transaction`, handing it the aggregate
 * repositories bound to that transaction (built per run by `makeRepositories`). Commits when the work resolves,
 * rolls back if it throws. Implements the DB-agnostic {@link IUnitOfWork} port from `@zeroxsolutions/cosmic`;
 * the transport builds the `db` client from its connection string (`core-db-client-factory`) and passes it in.
 */
export class DrizzleUnitOfWork<TSchema extends Record<string, unknown>, TRepositories>
  implements IUnitOfWork<TRepositories>
{
  constructor(
    private readonly db: PostgresJsDatabase<TSchema>,
    private readonly makeRepositories: (tx: Transaction<TSchema>) => TRepositories,
  ) {}

  run<T>(work: (repositories: TRepositories) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => work(this.makeRepositories(tx)));
  }
}
