import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DrizzleUnitOfWork } from './unit-of-work.js';

describe('DrizzleUnitOfWork', () => {
  it('runs the work inside a transaction with tx-bound repositories and returns its result', async () => {
    const tx = { marker: 'tx' };
    const fakeDb = {
      transaction: <T>(work: (t: unknown) => Promise<T>) => work(tx),
    } as unknown as PostgresJsDatabase<Record<string, unknown>>;

    const uow = new DrizzleUnitOfWork(fakeDb, (boundTx) => ({ boundTx }));

    let repositoriesTx: unknown;
    const result = await uow.run(async (repositories) => {
      repositoriesTx = repositories.boundTx;
      return 'committed';
    });

    expect(result).toBe('committed');
    expect(repositoriesTx).toBe(tx);
  });

  it('propagates a failure so the transaction rolls back', async () => {
    const fakeDb = {
      transaction: <T>(work: (t: unknown) => Promise<T>) => work({}),
    } as unknown as PostgresJsDatabase<Record<string, unknown>>;

    const uow = new DrizzleUnitOfWork(fakeDb, () => ({}));

    await expect(
      uow.run(async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
  });
});
