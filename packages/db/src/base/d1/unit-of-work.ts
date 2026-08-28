import type { IUnitOfWork } from '@zeroxsolutions/cosmic';
import type { BatchItem } from 'drizzle-orm/batch';
import type { DrizzleD1Database } from 'drizzle-orm/d1';

/**
 * Sink for write statements collected during a unit-of-work run, flushed as one atomic D1 `batch()`
 * when `work` resolves. Nothing pushes here on its own: this package's D1 `BaseRepository` mutators
 * execute immediately, so only the outbox and a consumer's own repositories enlist.
 */
export interface WriteCollector {
  push(statement: BatchItem<'sqlite'>): void;
}

/**
 * Per-run context the unit-of-work hands to `makeRepositories`: the live database for immediate
 * reads, and the per-run {@link WriteCollector} an enlisted write pushes into. Reads are NOT
 * isolated - D1 has no interactive transactions, so `work` gets no read snapshot.
 */
export interface D1UowContext<TSchema extends Record<string, unknown> = Record<string, unknown>> {
  db: DrizzleD1Database<TSchema>;
  collector: WriteCollector;
}

/**
 * The D1/SQLite unit of work: collects the run's write statements and flushes them as ONE atomic
 * D1 `batch()` once `work` resolves, implementing {@link IUnitOfWork} from `@zeroxsolutions/cosmic`.
 * If `work` throws, nothing flushes.
 *
 * The shape differs from the Postgres variant because D1 has no interactive transactions, so there
 * is no closure to run `work` inside and no read snapshot. Cloudflare documents `batch()` as atomic
 * ("if a statement fails, an error is thrown and all statements are rolled back"), which is what
 * makes the flush all-or-nothing.
 */
export class DrizzleD1UnitOfWork<
  TSchema extends Record<string, unknown>,
  TRepositories,
> implements IUnitOfWork<TRepositories>
{
  constructor(
    private readonly db: DrizzleD1Database<TSchema>,
    private readonly makeRepositories: (ctx: D1UowContext<TSchema>) => TRepositories,
  ) {}

  async run<T>(work: (repositories: TRepositories) => Promise<T>): Promise<T> {
    const collected: BatchItem<'sqlite'>[] = [];
    const collector: WriteCollector = {
      push: (statement) => {
        collected.push(statement);
      },
    };
    const repositories = this.makeRepositories({ db: this.db, collector });
    const result = await work(repositories);
    // `db.batch` requires a non-empty readonly tuple; the cast narrows the array to one.
    if (collected.length > 0) {
      await this.db.batch(
        collected as unknown as Readonly<[BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]>,
      );
    }
    return result;
  }
}
