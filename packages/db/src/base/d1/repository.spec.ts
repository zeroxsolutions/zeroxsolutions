import { eq, relations } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { DatabaseSync } from 'node:sqlite';
import { FakeD1Database } from './d1.testing.js';
import { BaseRepository } from './repository.js';

// Export names differ from table names, as in the Postgres spec: a relation names its target by TABLE name.
const authorTable = sqliteTable('authors', { id: text('id').primaryKey(), name: text('name') });
const bookTable = sqliteTable('books', {
  id: text('id').primaryKey(),
  authorId: text('author_id'),
  title: text('title'),
});
// Three rows that tie on `rank`, inserted in reverse key order, so the table's own order and the key
// order differ and a read that orders by `rank` alone answers the first.
const tiedRows = sqliteTable('tied_rows', { id: text('id').primaryKey(), rank: integer('rank') });
const authorRelations = relations(authorTable, ({ many }) => ({ books: many(bookTable) }));
const bookRelations = relations(bookTable, ({ one }) => ({
  author: one(authorTable, { fields: [bookTable.authorId], references: [authorTable.id] }),
}));
const schema = { authorTable, bookTable, authorRelations, bookRelations };

class BookRepository extends BaseRepository<typeof bookTable, typeof schema, 'bookTable'> {}
class AuthorRepository extends BaseRepository<typeof authorTable> {}
class TiedRowRepository extends BaseRepository<typeof tiedRows> {}

let books: BookRepository;
let authors: AuthorRepository;
let tied: TiedRowRepository;

beforeAll(() => {
  const underlying = new DatabaseSync(':memory:');
  underlying.exec(`
    CREATE TABLE authors (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE books (id TEXT PRIMARY KEY, author_id TEXT, title TEXT);
    INSERT INTO authors VALUES ('a1', 'Le Guin');
    INSERT INTO books VALUES ('b1', 'a1', 'A Wizard of Earthsea');
    INSERT INTO books VALUES ('b2', 'a1', 'The Dispossessed');
    CREATE TABLE tied_rows (id TEXT PRIMARY KEY, rank INTEGER);
    INSERT INTO tied_rows VALUES ('c', 1), ('b', 1), ('a', 1);
    INSERT INTO books VALUES ('b4', NULL, 'Tied'), ('b3', NULL, 'Tied');
  `);
  // The fake carries the surface drizzle's D1 session calls, not the whole `D1Database` declaration.
  const d1 = new FakeD1Database(underlying) as never;
  books = new BookRepository(drizzle(d1, { schema }), bookTable, 'bookTable');
  authors = new AuthorRepository(drizzle(d1), authorTable);
  tied = new TiedRowRepository(drizzle(d1), tiedRows);
});

describe('a fieldset narrows what the D1 finder loads', () => {
  it('loads the named columns and the primary key', async () => {
    const [book] = await books.findAll(undefined, { fields: { books: ['title'] } });
    expect(book).toEqual({ id: 'b1', title: 'A Wizard of Earthsea' });
  });

  it('loads the primary key alone for an empty fieldset', async () => {
    await expect(books.findOne(undefined, { fields: { books: [] } })).resolves.toEqual({ id: 'b1' });
  });

  it('loads the related primary key for a relationship the fieldset names', async () => {
    await expect(books.findOne(undefined, { fields: { books: ['author'] } })).resolves.toEqual({
      id: 'b1',
      author: { id: 'a1' },
    });
  });

  it('loads an included relation under its own table fieldset', async () => {
    await expect(
      books.findOne(undefined, { fields: { books: ['title'], authors: ['name'] }, include: ['author'] }),
    ).resolves.toEqual({ id: 'b1', title: 'A Wizard of Earthsea', author: { id: 'a1', name: 'Le Guin' } });
  });

  it('gives a relation spelled out in `with` its own shape over the one `include` builds', async () => {
    await expect(
      books.findOne(undefined, { fields: { books: [], authors: [] }, include: ['author'], with: { author: true } }),
    ).resolves.toEqual({ id: 'b1', author: { id: 'a1', name: 'Le Guin' } });
  });

  it('adds root `columns` to the fieldset', async () => {
    await expect(
      books.findOne(undefined, { fields: { books: ['title'] }, columns: { authorId: true } }),
    ).resolves.toEqual({ id: 'b1', title: 'A Wizard of Earthsea', authorId: 'a1' });
  });

  it('narrows a repository given no queryKey, which reads its own table', async () => {
    await expect(authors.findOne(undefined, { fields: { authors: [] } })).resolves.toEqual({ id: 'a1' });
  });
});

/** Every row a read answers, fetched one row per statement, the way a client walks pages. */
async function walk<R>(read: (offset: number) => Promise<R[]>, rows: number): Promise<R[]> {
  const walked: R[] = [];
  for (let offset = 0; offset < rows; offset++) walked.push(...(await read(offset)));
  return walked;
}

describe('rows that tie on the sort hold one order across every D1 page', () => {
  it('breaks the tie with the primary key, so a walk repeats no row and skips none', async () => {
    const walked = await walk(
      (offset) => tied.findAll(undefined, { limit: 1, offset, sort: [{ field: 'rank', direction: 'asc' }] }),
      3,
    );
    expect(walked.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('orders a read given no sort by the primary key rather than by nothing', async () => {
    const walked = await walk((offset) => tied.findAll(undefined, { limit: 1, offset }), 3);
    expect(walked.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('breaks the tie on the relational branch an include takes too', async () => {
    const walked = await walk(
      (offset) =>
        books.findAll(eq(bookTable.title, 'Tied'), {
          include: ['author'],
          limit: 1,
          offset,
          sort: [{ field: 'title', direction: 'asc' }],
        }),
      2,
    );
    expect(walked.map((book) => book.id)).toEqual(['b3', 'b4']);
  });
});
