import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { pgTable, text } from 'drizzle-orm/pg-core';
import { Pool } from 'pg';
import { CONTAINER_TIMEOUT_MS } from '../../testing/index.js';
import { POSTGRES_IMAGE } from '../../testing/postgres-image.js';
import { BaseRepository, type Transaction } from './repository.js';
import { DrizzleUnitOfWork } from './unit-of-work.js';

const notes = pgTable('notes', { id: text('id').primaryKey(), body: text('body') });
const schema = { notes };

class NoteRepository extends BaseRepository<typeof notes, typeof schema, 'notes'> {}

let container: StartedPostgreSqlContainer;
let pool: Pool;
let db: NodePgDatabase<typeof schema>;
let uow: DrizzleUnitOfWork<typeof schema, { notes: NoteRepository; tx: Transaction<typeof schema> }>;

beforeAll(async () => {
  container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  pool = new Pool({ connectionString: container.getConnectionUri() });
  await pool.query('create table notes (id text primary key, body text)');
  db = drizzle(pool, { schema });
  uow = new DrizzleUnitOfWork(db, (tx) => ({ notes: new NoteRepository(db, notes, 'notes'), tx }));
}, CONTAINER_TIMEOUT_MS);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
});

describe('DrizzleUnitOfWork over node-postgres', () => {
  it('commits a write a repository made in the transaction, and reads it back', async () => {
    await uow.run(({ notes: repository, tx }) => repository.create({ id: 'committed', body: 'kept' }, { tx }));

    await expect(new NoteRepository(db, notes, 'notes').findOneById('committed')).resolves.toMatchObject({
      body: 'kept',
    });
  });

  it('rolls back a write a repository made in the transaction when the work throws', async () => {
    await expect(
      uow.run(async ({ notes: repository, tx }) => {
        await repository.create({ id: 'rolled-back', body: 'gone' }, { tx });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    await expect(new NoteRepository(db, notes, 'notes').existsById('rolled-back')).resolves.toBe(false);
  });
});
