import type { IUnitOfWork } from '@zeroxsolutions/cosmic';
import type { BatchItem } from 'drizzle-orm/batch';
import type { DrizzleD1Database } from 'drizzle-orm/d1';

/**
 * Sink for write statements collected during a unit-of-work run. Repository mutators and
 * {@link DrizzleOutbox.stage} push prepared statements here; on `work` resolution the unit-of-work
 * flushes the collected statements as one atomic D1 `batch()`.
 */
export interface WriteCollector {
  push(statement: BatchItem<'sqlite'>): void;
}

/**
 * Per-run context the unit-of-work hands to `makeRepositories`: the live database for immediate
 * reads, and the per-run collector that mutators and the outbox push into. Reads execute
 * immediately against current data (D1 has no interactive transactions, so `work` does not get a
 * transaction-isolated snapshot); writes collect into {@link WriteCollector} until flush.
 */
export interface D1UowContext<TSchema extends Record<string, unknown> = Record<string, unknown>> {
  db: DrizzleD1Database<TSchema>;
  collector: WriteCollector;
}

/**
 * The D1/SQLite unit of work: a batch-collect write unit implementing the driver-agnostic
 * {@link IUnitOfWork} port from `@zeroxsolutions/cosmic`.
 *
 * D1 has NO interactive transactions (verified against drizzle issues #2463 and #4212 and the D1
 * docs), so unlike the Postgres variant - which runs `work` inside one `db.transaction` closure
 * with a consistent read snapshot - this unit of work COLLECTS write statements during `work` and
 * flushes them as ONE atomic D1 `batch()` after `work` resolves. If `work` throws, nothing flushes
 * (equivalent to rollback). Reads inside `work` execute immediately against current data and are
 * NOT isolated; load-then-write consistency is the forward path's job (optimistic locking, see the
 * README).
 *
 * Confirmed D1 batch API (verified against installed `drizzle-orm@0.45.1/d1/driver.d.ts`):
 * `DrizzleD1Database.batch<U extends BatchItem<'sqlite'>, T extends Readonly<[U, ...U[]]>>(batch: T)`
 * is exposed directly on the drizzle DB. The drizzle D1 session reaches the underlying D1 binding's
 * `batch()` for us, so the unit-of-work does not need to touch the raw binding. Per the Cloudflare
 * D1 docs, `batch()` is documented as atomic - "if a statement fails, an error is thrown and all
 * statements are rolled back" - which is what gives this batch-collect unit its all-or-nothing
 * guarantee.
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
    // Flush one atomic D1 batch. `db.batch` requires a non-empty readonly tuple; the cast is the
    // narrowing from `BatchItem<'sqlite'>[]` to `Readonly<[BatchItem<'sqlite'>, ...]>`.
    if (collected.length > 0) {
      await this.db.batch(
        collected as unknown as Readonly<[BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]]>,
      );
    }
    return result;
  }
}
