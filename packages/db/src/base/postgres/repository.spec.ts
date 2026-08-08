import { PGlite } from '@electric-sql/pglite';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/pglite';
import { MAX_PAGE_SIZE } from '../../utils/constants.js';
import { BaseRepository } from './repository.js';

const rows = pgTable('rows', { id: text('id').primaryKey(), n: integer('n') });

class RowRepository extends BaseRepository<typeof rows> {}

let repository: RowRepository;

beforeAll(async () => {
  const client = new PGlite();
  await client.exec('create table rows (id text primary key, n integer)');
  for (let n = 0; n < 150; n++) {
    await client.query('insert into rows values ($1, $2)', [String(n).padStart(3, '0'), n]);
  }
  repository = new RowRepository(drizzle(client), rows);
});

describe('the page window the repository actually serves', () => {
  // Asserted by executing the read, not by reading the constant back: the clamp is silent - a
  // caller asking for more gets a short page and no signal - so only counting rows shows it.
  it('serves no more than the maximum page, whatever was asked for', async () => {
    expect(MAX_PAGE_SIZE).toBe(100);
    await expect(repository.findAll(undefined, { limit: 150 }).then((r) => r.length)).resolves.toBe(
      100,
    );
  });

  it('serves a smaller page as asked', async () => {
    await expect(repository.findAll(undefined, { limit: 5 }).then((r) => r.length)).resolves.toBe(5);
  });

  it('orders by the sort it was given, under that name', async () => {
    const page = await repository.findAll(undefined, {
      limit: 3,
      sort: [{ field: 'n', direction: 'desc' }],
    });
    expect(page.map((row) => row.n)).toEqual([149, 148, 147]);
  });
});
