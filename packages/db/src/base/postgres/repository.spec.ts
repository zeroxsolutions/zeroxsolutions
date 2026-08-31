import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { relations } from 'drizzle-orm';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { POSTGRES_IMAGE } from '../../testing/index.js';
import { MAX_PAGE_SIZE } from '../../utils/constants.js';
import { BaseRepository } from './repository.js';

const rows = pgTable('rows', { id: text('id').primaryKey(), n: integer('n') });

// The export names deliberately differ from the table names, which is what the nested include below
// catches: a relation names its target by TABLE name, the schema is keyed by EXPORT name.
const authorTable = pgTable('authors', { id: text('id').primaryKey(), name: text('name') });
const bookTable = pgTable('books', {
  id: text('id').primaryKey(),
  authorId: text('author_id'),
  title: text('title'),
});
const authorRelations = relations(authorTable, ({ many }) => ({ books: many(bookTable) }));
const bookRelations = relations(bookTable, ({ one }) => ({
  author: one(authorTable, { fields: [bookTable.authorId], references: [authorTable.id] }),
}));
const schema = { authorTable, bookTable, authorRelations, bookRelations };

class RowRepository extends BaseRepository<typeof rows> {}
class BookRepository extends BaseRepository<typeof bookTable, typeof schema, 'bookTable'> {}

/** A book row plus whatever the include fetched alongside it. */
type BookWith<T> = typeof bookTable.$inferSelect & T;

let repository: RowRepository;
let books: BookRepository;
let container: StartedPostgreSqlContainer;
let client: ReturnType<typeof postgres>;

beforeAll(async () => {
  container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  client = postgres(container.getConnectionUri());
  await client.unsafe('create table rows (id text primary key, n integer)');
  for (let n = 0; n < 150; n++) {
    await client.unsafe('insert into rows values ($1, $2)', [String(n).padStart(3, '0'), n]);
  }
  await client.unsafe('create table authors (id text primary key, name text)');
  await client.unsafe('create table books (id text primary key, author_id text, title text)');
  await client.unsafe("insert into authors values ('a1', 'Le Guin')");
  await client.unsafe("insert into books values ('b1', 'a1', 'A Wizard of Earthsea')");
  await client.unsafe("insert into books values ('b2', 'a1', 'The Dispossessed')");

  repository = new RowRepository(drizzle(client), rows);
  books = new BookRepository(drizzle(client, { schema }), bookTable, 'bookTable');
});

afterAll(async () => {
  await client?.end();
  await container?.stop();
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

describe('an include path list reaches the relational fetch', () => {
  it('fetches the related row a single-segment path names', async () => {
    const [book] = await books.findAll<BookWith<{ author?: { name: string } }>>(undefined, {
      include: ['author'],
    });
    expect(book?.author?.name).toBe('Le Guin');
  });

  it('preserves the nesting of a path reached through another relation', async () => {
    const [book] = await books.findAll<BookWith<{ author?: { books?: { id: string }[] } }>>(undefined, {
      include: ['author.books'],
    });
    expect(book?.author?.books?.map((one) => one.id)).toEqual(['b1', 'b2']);
  });

  it('fetches nothing extra when no path was asked for', async () => {
    const [book] = await books.findAll<BookWith<{ author?: unknown }>>(undefined, {});
    expect(book).not.toHaveProperty('author');
  });

  it('reaches findOne too, which takes the same option', async () => {
    const book = await books.findOne<BookWith<{ author?: { name: string } }>>(undefined, {
      include: ['author'],
    });
    expect(book?.author?.name).toBe('Le Guin');
  });

  it('refuses a path the schema cannot resolve, naming it', async () => {
    // Asserting the path is in the message: drizzle raises here anyway, but names neither the path
    // nor the relation, so a type-only assertion would pass without the guard.
    await expect(books.findAll(undefined, { include: ['publisher'] })).rejects.toThrow('publisher');
  });

  it('names the whole path when the unresolvable segment is a nested one', async () => {
    await expect(books.findAll(undefined, { include: ['author.publisher'] })).rejects.toThrow(
      'author.publisher',
    );
  });
});
