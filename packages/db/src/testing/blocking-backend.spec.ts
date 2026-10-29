import { eq } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import type { Executor } from '../base/postgres/index.js';
import {
  type BackendRun,
  CONTAINER_TIMEOUT_MS,
  type DisposablePostgres,
  runOnBackend,
  startDisposablePostgres,
  waitUntilBlockedBy,
} from './index.js';
import { POSTGRES_IMAGE } from './postgres-image.js';

const locks = pgTable('locks', { id: text('id').primaryKey() });
const schema = { locks };

let database: DisposablePostgres<typeof schema>;

beforeAll(async () => {
  database = await startDisposablePostgres(schema, POSTGRES_IMAGE);
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await database?.stop();
});

beforeEach(async () => {
  await database.db.delete(locks);
  await database.db.insert(locks).values({ id: 'row' });
});

interface Gate {
  opened: Promise<void>;
  open(): void;
}

function gate(): Gate {
  let open = (): void => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

/** Takes the row's lock, waiting behind whoever holds it, and keeps it until `release` opens. */
function lockRow(release: Gate): BackendRun<void> {
  return runOnBackend(database.db, async (tx) => {
    await tx.select().from(locks).where(eq(locks.id, 'row')).for('update');
    await release.opened;
  });
}

/** Holds a transaction open, contending for nothing, until `release` opens. */
function idle(release: Gate): BackendRun<void> {
  return runOnBackend(database.db, async () => {
    await release.opened;
  });
}

/** Reads the locked rows' ids through whatever executor a repository in this package is handed. */
async function lockIds(executor: Executor<typeof schema>): Promise<string[]> {
  const rows = await executor.select({ id: locks.id }).from(locks);
  return rows.map((row) => row.id);
}

describe('running work on a backend', () => {
  it('hands the work a transaction of the driver the database came from', async () => {
    const run = runOnBackend(database.db, (tx) => lockIds(tx));

    await expect(run.result).resolves.toEqual(['row']);
  });
});

describe('waiting until a backend is blocked by a named holder', () => {
  it('resolves once the waiter queues behind the holder', async () => {
    const release = gate();
    const holder = lockRow(release);
    await holder.pid;
    const waiter = lockRow(release);
    try {
      await expect(waitUntilBlockedBy(database.db, waiter, holder)).resolves.toBeUndefined();
    } finally {
      release.open();
      await Promise.all([holder.result, waiter.result]);
    }
  });

  it('does not take a third session blocked by the same holder for the waiter it was asked about', async () => {
    const release = gate();
    const holder = lockRow(release);
    await holder.pid;
    const queued = lockRow(release);
    const bystander = idle(release);
    try {
      await waitUntilBlockedBy(database.db, queued, holder);

      await expect(
        waitUntilBlockedBy(database.db, await bystander.pid, await holder.pid, { timeoutMs: 300 }),
      ).rejects.toThrow(/timed out/);
    } finally {
      release.open();
      await Promise.all([holder.result, queued.result, bystander.result]);
    }
  });

  it('rejects when the waiter ends before anything blocks it', async () => {
    const release = gate();
    const holder = lockRow(release);
    await holder.pid;
    const waiter = runOnBackend(database.db, async () => 'done');
    try {
      await expect(waitUntilBlockedBy(database.db, waiter, holder)).rejects.toThrow(
        new RegExp(`backend ${await waiter.pid} ended before backend ${await holder.pid} blocked it`),
      );
    } finally {
      release.open();
      await holder.result;
    }
  });

  it('times out on a wait nothing contends, naming both backends', async () => {
    const release = gate();
    const holder = lockRow(release);
    const waiter = idle(release);
    try {
      await expect(waitUntilBlockedBy(database.db, waiter, holder, { timeoutMs: 200 })).rejects.toThrow(
        `timed out after 200 ms waiting for backend ${await holder.pid} to block backend ${await waiter.pid}`,
      );
    } finally {
      release.open();
      await Promise.all([holder.result, waiter.result]);
    }
  });
});
