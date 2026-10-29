import { type ExtractTablesWithRelations, sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from 'drizzle-orm/pg-core';

/** Work running in its own transaction, on a backend a spec can name in a lock wait. */
export interface BackendRun<T> {
  /** The backend the work runs on, known once its transaction has started. */
  pid: Promise<number>;
  /** The work's own result. */
  result: Promise<T>;
}

/** How long {@link waitUntilBlockedBy} polls, and how often. */
export interface BlockedWaitOptions {
  /** Milliseconds before the wait rejects; 5000 when omitted. */
  timeoutMs?: number;
  /** Milliseconds between two polls; 20 when omitted. */
  intervalMs?: number;
}

/**
 * Opens a transaction on `db`, reads the backend it runs on, then runs `work` inside it.
 *
 * `work` is handed a transaction of `db`'s own driver, so it can pass that transaction on to code
 * typed on the driver, such as this package's postgres `Executor`.
 *
 * The transaction holds one pooled connection until `work` settles, so a spec can hold a lock on one
 * backend and queue a second backend behind it. `pid` rejects with `result` when the transaction
 * cannot start.
 */
export function runOnBackend<TQueryResult extends PgQueryResultHKT, TSchema extends Record<string, unknown>, T>(
  db: PgDatabase<TQueryResult, TSchema>,
  work: (tx: PgTransaction<TQueryResult, TSchema, ExtractTablesWithRelations<TSchema>>) => Promise<T>,
): BackendRun<T> {
  let resolvePid = (_pid: number): void => undefined;
  let rejectPid = (_reason: unknown): void => undefined;
  const pid = new Promise<number>((resolve, reject) => {
    resolvePid = resolve;
    rejectPid = reject;
  });
  // A caller that awaits only `result` still hears a failed start through it, so the copy of that
  // failure on `pid` must not also surface as an unhandled rejection.
  pid.catch(() => undefined);
  const result = db.transaction(async (tx) => {
    const [backend] = await tx.select({ pid: sql<number>`pid` }).from(sql`pg_backend_pid() as pid`);
    if (backend === undefined) throw new Error('pg_backend_pid() returned no row');
    resolvePid(backend.pid);
    return work(tx);
  });
  result.catch(rejectPid);
  return { pid, result };
}

/**
 * Resolves once backend `holder` is among the backends `waiter` waits on for a lock.
 *
 * Only that pair counts: another backend queued behind `holder`, from this spec or from another file
 * sharing the server, never satisfies the wait. Each argument is a {@link BackendRun} or a bare pid.
 *
 * @throws Error when `waiter`'s result settles before `holder` blocks it, which means the lock was
 * never contended, or when `timeoutMs` passes; both messages name the two pids.
 */
export async function waitUntilBlockedBy(
  db: PgDatabase<PgQueryResultHKT, Record<string, unknown>>,
  waiter: BackendRun<unknown> | number,
  holder: BackendRun<unknown> | number,
  options: BlockedWaitOptions = {},
): Promise<void> {
  const { timeoutMs = 5000, intervalMs = 20 } = options;
  const deadline = Date.now() + timeoutMs;
  let waiterEnded = false;
  if (typeof waiter !== 'number') {
    waiter.result.then(
      () => (waiterEnded = true),
      () => (waiterEnded = true),
    );
  }
  const waiterPid = typeof waiter === 'number' ? waiter : await waiter.pid;
  const holderPid = typeof holder === 'number' ? holder : await holder.pid;
  for (;;) {
    const [row] = await db
      .select({ blocked: sql<boolean>`${holderPid} = any(blockers)` })
      .from(sql`pg_blocking_pids(${waiterPid}) as blockers`);
    if (row?.blocked === true) return;
    if (waiterEnded) throw new Error(`backend ${waiterPid} ended before backend ${holderPid} blocked it`);
    if (Date.now() >= deadline) {
      throw new Error(`timed out after ${timeoutMs} ms waiting for backend ${holderPid} to block backend ${waiterPid}`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
