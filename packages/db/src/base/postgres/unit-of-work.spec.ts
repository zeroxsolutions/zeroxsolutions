import { pgTable, text } from 'drizzle-orm/pg-core';
import {
  CONTAINER_TIMEOUT_MS,
  type DisposablePostgres,
  startDisposablePostgres,
} from '../../testing/index.js';
import { POSTGRES_IMAGE } from '../../testing/postgres-image.js';
import type { Transaction } from './repository.js';
import { DrizzleUnitOfWork } from './unit-of-work.js';

const notes = pgTable('notes', { id: text('id').primaryKey() });
const schema = { notes };

let database: DisposablePostgres<typeof schema>;
let uow: DrizzleUnitOfWork<typeof schema, { tx: Transaction<typeof schema> }>;

beforeAll(async () => {
  database = await startDisposablePostgres(schema, POSTGRES_IMAGE);
  uow = new DrizzleUnitOfWork(database.db, (tx) => ({ tx }));
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await database?.stop();
});

/** Every id below is distinct, so the three cases share one table without depending on their order. */
async function idsInTable(): Promise<string[]> {
  return (await database.db.select().from(notes)).map((row) => row.id);
}

describe('DrizzleUnitOfWork', () => {
  it('commits every write the work made, and returns its result', async () => {
    const result = await uow.run(async ({ tx }) => {
      await tx.insert(notes).values({ id: 'committed' });
      return 'done';
    });

    expect(result).toBe('done');
    await expect(idsInTable()).resolves.toContain('committed');
  });

  it('rolls back every write the work made when it throws', async () => {
    await expect(
      uow.run(async ({ tx }) => {
        await tx.insert(notes).values({ id: 'rolled-back' });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    await expect(idsInTable()).resolves.not.toContain('rolled-back');
  });

  it('hands the work a transaction the ambient connection cannot read yet', async () => {
    // Read through `database.db` rather than through `tx`: a repository resolved on the ambient
    // client instead of the transaction still writes and still passes, so isolation is the only
    // thing that separates the two.
    let ambientDuringWork: string[] = [];

    await uow.run(async ({ tx }) => {
      await tx.insert(notes).values({ id: 'in-flight' });
      ambientDuringWork = await idsInTable();
    });

    expect(ambientDuringWork).not.toContain('in-flight');
    await expect(idsInTable()).resolves.toContain('in-flight');
  });
});
