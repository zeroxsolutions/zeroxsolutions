import { count, eq, relations, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { DatabaseSync } from 'node:sqlite';
import { UnknownReadName } from '../../utils/read.js';
import { defineReads } from '../../utils/reads.js';
import { FakeD1Database } from './d1.testing.js';
import { BaseRepository, type CountOptions, type FindAllOptions } from './repository.js';

// Export names differ from table names, as in the Postgres spec: a relation names its target by TABLE name.
const authorTable = sqliteTable('authors', {
  id: text('id').primaryKey(),
  name: text('name'),
  deletedAt: integer('deleted_at', { mode: 'timestamp' }),
});
const bookTable = sqliteTable('books', {
  id: text('id').primaryKey(),
  authorId: text('author_id'),
  title: text('title'),
  deletedAt: integer('deleted_at', { mode: 'timestamp' }),
});
// Three rows that tie on `rank`, inserted in reverse key order, so the table's own order and the key
// order differ and a read that orders by `rank` alone answers the first.
const tiedRows = sqliteTable('tied_rows', { id: text('id').primaryKey(), rank: integer('rank') });
const authorRelations = relations(authorTable, ({ many }) => ({ books: many(bookTable) }));
const bookRelations = relations(bookTable, ({ one }) => ({
  author: one(authorTable, { fields: [bookTable.authorId], references: [authorTable.id] }),
}));
const schema = { authorTable, bookTable, authorRelations, bookRelations };
/** What a request hands the finder for the `favourite` name to be decided against. */
type BookReadContext = { favourite: string };

const READS = defineReads<typeof schema, BookReadContext>(schema, {
  bookTable: {
    orderBy: [{ field: 'title', direction: 'desc' }],
    virtual: {
      favourite: {
        filter: (_condition, { context }) =>
          context === undefined ? undefined : sql`${bookTable.title} = ${context.favourite}`,
        order: ({ context }) => sql`${bookTable.title} = ${context?.favourite ?? null}`,
      },
    },
  },
});

class BookRepository extends BaseRepository<typeof bookTable, typeof schema, 'bookTable'> {
  findAllByAuthorId(authorId: string, options?: FindAllOptions<typeof schema, 'bookTable'>): Promise<Book[]> {
    return this.findAllWhere(eq(bookTable.authorId, authorId), options);
  }

  /** A hand-written aggregate over the rows a read under `options` matches: one grouped count, not one per author. */
  async countByAuthorId(options?: CountOptions): Promise<{ authorId: string | null; count: number }[]> {
    return this.db
      .select({ authorId: bookTable.authorId, count: count() })
      .from(bookTable)
      .where(this.matchConditionOf(undefined, options))
      .groupBy(bookTable.authorId)
      .orderBy(bookTable.authorId);
  }
}
type Book = typeof bookTable.$inferSelect;

class AuthorRepository extends BaseRepository<typeof authorTable, typeof schema, 'authorTable'> {}
class TiedRowRepository extends BaseRepository<typeof tiedRows> {}

let books: BookRepository;
let authors: AuthorRepository;
let tied: TiedRowRepository;

beforeAll(() => {
  const underlying = new DatabaseSync(':memory:');
  underlying.exec(`
    CREATE TABLE authors (id TEXT PRIMARY KEY, name TEXT, deleted_at INTEGER);
    CREATE TABLE books (id TEXT PRIMARY KEY, author_id TEXT, title TEXT, deleted_at INTEGER);
    INSERT INTO authors VALUES ('a1', 'Le Guin', NULL), ('a2', 'Gone', 1);
    INSERT INTO books VALUES ('b1', 'a1', 'A Wizard of Earthsea', NULL);
    INSERT INTO books VALUES ('b2', 'a1', 'The Dispossessed', NULL);
    INSERT INTO books VALUES ('b5', 'a1', 'Lost', 1);
    INSERT INTO books VALUES ('b6', 'a2', 'Orphan', NULL);
    CREATE TABLE tied_rows (id TEXT PRIMARY KEY, rank INTEGER);
    INSERT INTO tied_rows VALUES ('c', 1), ('b', 1), ('a', 1);
    INSERT INTO books VALUES ('b4', NULL, 'Tied', NULL), ('b3', NULL, 'Tied', NULL);
  `);
  // The fake carries the surface drizzle's D1 session calls, not the whole `D1Database` declaration.
  const d1 = new FakeD1Database(underlying) as never;
  books = new BookRepository(drizzle(d1, { schema }), bookTable, 'bookTable', READS);
  authors = new AuthorRepository(drizzle(d1, { schema }), authorTable, 'authorTable', READS);
  tied = new TiedRowRepository(drizzle(d1), tiedRows);
});

describe('a read names what the D1 finder loads', () => {
  it('loads the named root columns and the primary key', async () => {
    await expect(books.findOneById('b1', { read: { columns: ['title'] } })).resolves.toEqual({
      id: 'b1',
      title: 'A Wizard of Earthsea',
    });
  });

  it('loads exactly the named columns of a relation', async () => {
    await expect(
      books.findOneById('b1', { read: { columns: [], relations: { author: { columns: ['name'] } } } }),
    ).resolves.toEqual({ id: 'b1', author: { name: 'Le Guin' } });
  });

  it('refuses a relation the table does not hold', async () => {
    await expect(books.findAll({ read: { relations: { publisher: {} } } })).rejects.toThrow(UnknownReadName);
  });
});

describe('the soft-delete condition holds at every D1 level', () => {
  it('leaves the marked rows of a relation out, in the order READS declares', async () => {
    const author = await authors.findOneById<{ id: string; books: { id: string }[] }>('a1', {
      read: { columns: [], relations: { books: { columns: ['id'] } } },
    });
    expect(author?.books.map((book) => book.id)).toEqual(['b2', 'b1']);
  });

  it('answers a marked row of a relation to one as no row, unless the relation asks for it', async () => {
    await expect(
      books.findOneById('b6', { read: { columns: [], relations: { author: { columns: ['id'] } } } }),
    ).resolves.toEqual({
      id: 'b6',
      author: null,
    });
    await expect(
      books.findOneById('b6', { read: { columns: [], relations: { author: { columns: ['id'], softDeleted: true } } } }),
    ).resolves.toEqual({ id: 'b6', author: { id: 'a2' } });
  });
});

describe('a D1 filter, order and count', () => {
  it('matches text with LIKE, which SQLite has and reads without case, and counts under the same filter', async () => {
    const contains = [{ field: 'title', operator: 'contains', value: 'THE' }] as const;
    const [page, total] = await books.findAllAndCount({ filter: contains, read: { columns: [] } });
    expect([page.map((book) => book.id), total]).toEqual([['b2'], 1]);
  });

  it('counts every match whatever page window the page takes', async () => {
    const byAuthor = [{ field: 'author', operator: 'equals', value: 'a1' }] as const;
    const [page, total] = await books.findAllAndCount({ filter: byAuthor, read: { columns: [] }, limit: 1, offset: 1 });
    expect([page.map((book) => book.id), total]).toEqual([['b2'], 2]);
  });

  it('decides a virtual name against the context its finder was handed, in the page, its order and its count', async () => {
    const favourite = [{ field: 'favourite', operator: 'equals', value: true }] as const;
    const [page, total] = await books.findAllAndCount({
      filter: favourite,
      context: { favourite: 'Tied' },
      read: { columns: [] },
    });
    expect([page.map((book) => book.id), total]).toEqual([['b3', 'b4'], 2]);
    const first = await books.findAll({
      orderBy: [{ field: 'favourite', direction: 'desc' }],
      context: { favourite: 'Orphan' },
      read: { columns: [] },
      limit: 1,
    });
    expect(first.map((book) => book.id)).toEqual(['b6']);
  });

  it('hands a hand-written aggregate the condition a count under the same options runs', async () => {
    await expect(books.countByAuthorId()).resolves.toEqual([
      { authorId: null, count: 2 },
      { authorId: 'a1', count: 2 },
      { authorId: 'a2', count: 1 },
    ]);
    const favourite = [{ field: 'favourite', operator: 'equals', value: true }] as const;
    await expect(
      books.countByAuthorId({ filter: favourite, context: { favourite: 'The Dispossessed' } }),
    ).resolves.toEqual([{ authorId: 'a1', count: 1 }]);
  });

  it('filters a relationship by the id of the row it points at, inside a named finder', async () => {
    const page = await books.findAllByAuthorId('a1', { read: { columns: [] } });
    expect(page.map((book) => book.id)).toEqual(['b1', 'b2']);
    const filtered = await books.findAll({
      filter: [{ field: 'author', operator: 'equals', value: 'a1' }],
      read: { columns: [] },
    });
    expect(filtered.map((book) => book.id)).toEqual(['b1', 'b2']);
  });
});

/** Every row a read answers, fetched one row per statement, the way a client walks pages. */
async function walk<R>(read: (offset: number) => Promise<R[]>, rows: number): Promise<R[]> {
  const walked: R[] = [];
  for (let offset = 0; offset < rows; offset++) walked.push(...(await read(offset)));
  return walked;
}

describe('rows that tie on the order hold one order across every D1 page', () => {
  it('breaks the tie with the primary key, so a walk repeats no row and skips none', async () => {
    const walked = await walk(
      (offset) => tied.findAll({ limit: 1, offset, orderBy: [{ field: 'rank', direction: 'asc' }] }),
      3,
    );
    expect(walked.map((row) => row.id)).toEqual(['a', 'b', 'c']);
  });

  it('breaks the tie on the relational branch a relation takes too', async () => {
    const walked = await walk(
      (offset) =>
        books.findAll({
          filter: [{ field: 'title', operator: 'equals', value: 'Tied' }],
          read: { columns: [], relations: { author: {} } },
          limit: 1,
          offset,
          orderBy: [{ field: 'title', direction: 'asc' }],
        }),
      2,
    );
    expect(walked.map((book) => book.id)).toEqual(['b3', 'b4']);
  });
});

describe('the D1 writes keyed by id', () => {
  it('deletes every id it is handed', async () => {
    await tied.deleteAllById(['a', 'b']);
    await expect(tied.findAll().then((page) => page.map((row) => row.id))).resolves.toEqual(['c']);
  });
});
