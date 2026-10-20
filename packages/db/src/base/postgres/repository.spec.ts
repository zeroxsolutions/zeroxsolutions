import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { count, eq, relations, sql } from 'drizzle-orm';
import { integer, pgMaterializedView, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { POSTGRES_IMAGE } from '../../testing/postgres-image.js';
import { UnknownQueryField } from '../../utils/filter.js';
import { UnknownReadName } from '../../utils/read.js';
import { defineReads } from '../../utils/reads.js';
import { BaseRepository, BaseViewRepository, type CountOptions, type FindAllOptions } from './repository.js';

const rows = pgTable('rows', { id: text('id').primaryKey(), n: integer('n') });

// Three rows that tie on `rank`, inserted in reverse key order, so the table's own order and the key
// order differ and a read that orders by `rank` alone answers the first.
const tiedRows = pgTable('tied_rows', { id: text('id').primaryKey(), rank: integer('rank') });

// The export names deliberately differ from the table names: a relation names its target by TABLE
// name, the schema is keyed by EXPORT name.
const authorTable = pgTable('authors', {
  id: text('id').primaryKey(),
  name: text('name'),
  deletedAt: timestamp('deleted_at'),
});
const bookTable = pgTable('books', {
  id: text('id').primaryKey(),
  authorId: text('author_id'),
  title: text('title'),
  deletedAt: timestamp('deleted_at'),
});
const noteTable = pgTable('notes', { id: text('id').primaryKey(), deletedAt: timestamp('deleted_at') });
const authorRelations = relations(authorTable, ({ many }) => ({ books: many(bookTable) }));
const bookRelations = relations(bookTable, ({ one }) => ({
  author: one(authorTable, { fields: [bookTable.authorId], references: [authorTable.id] }),
}));
const schema = { authorTable, bookTable, noteTable, authorRelations, bookRelations };
const bookTitleView = pgMaterializedView('book_titles').as((qb) =>
  qb.select({ id: bookTable.id, title: bookTable.title, authorId: bookTable.authorId }).from(bookTable),
);

/** What a request hands the finder for the `favourite` name to be decided against. */
type BookReadContext = { favourite: string };

const READS = defineReads<typeof schema, BookReadContext>(schema, {
  bookTable: {
    orderBy: [{ field: 'title', direction: 'desc' }],
    virtual: {
      titleLength: {
        filter: (condition) => sql`length(${bookTable.title}) = ${'value' in condition ? condition.value : null}`,
        order: () => sql`length(${bookTable.title})`,
      },
      stamp: {
        filter: (condition, { at }) => sql`${at.toISOString()} = ${'value' in condition ? condition.value : null}`,
      },
      favourite: {
        filter: (_condition, { context }) =>
          context === undefined ? undefined : sql`${bookTable.title} = ${context.favourite}`,
        order: ({ context }) => sql`${bookTable.title} = ${context?.favourite ?? null}`,
      },
    },
  },
});

class RowRepository extends BaseRepository<typeof rows> {}
class TiedRowRepository extends BaseRepository<typeof tiedRows> {}
class AuthorRepository extends BaseRepository<typeof authorTable, typeof schema, 'authorTable'> {}
class NoteRepository extends BaseRepository<typeof noteTable, typeof schema, 'noteTable'> {}
class BookRepository extends BaseRepository<typeof bookTable, typeof schema, 'bookTable'> {
  /** A named finder: the only way a condition reaches the base. */
  findAllAndCountByAuthorId(
    authorId: string,
    options?: FindAllOptions<typeof schema, 'bookTable'>,
  ): Promise<[(typeof bookTable.$inferSelect)[], number]> {
    return this.findAllAndCountWhere(eq(bookTable.authorId, authorId), options);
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
class BookTitleRepository extends BaseViewRepository<typeof bookTitleView, typeof schema> {}

type Book = typeof bookTable.$inferSelect;

let repository: RowRepository;
let tied: TiedRowRepository;
let authors: AuthorRepository;
let books: BookRepository;
let notes: NoteRepository;
let bookTitles: BookTitleRepository;
let container: StartedPostgreSqlContainer;
let client: ReturnType<typeof postgres>;

beforeAll(async () => {
  container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  client = postgres(container.getConnectionUri());
  await client.unsafe('create table rows (id text primary key, n integer)');
  for (let n = 0; n < 150; n++) {
    await client.unsafe('insert into rows values ($1, $2)', [String(n).padStart(3, '0'), n]);
  }
  await client.unsafe('create table tied_rows (id text primary key, rank integer)');
  await client.unsafe("insert into tied_rows values ('c', 1), ('b', 1), ('a', 1)");
  await client.unsafe('create table authors (id text primary key, name text, deleted_at timestamp)');
  await client.unsafe('create table books (id text primary key, author_id text, title text, deleted_at timestamp)');
  await client.unsafe('create table notes (id text primary key, deleted_at timestamp)');
  await client.unsafe("insert into authors values ('a1', 'Le Guin', null), ('a2', 'Gone', now())");
  await client.unsafe(`insert into books values
    ('b1', 'a1', 'A Wizard of Earthsea', null),
    ('b2', 'a1', 'The Dispossessed', null),
    ('b5', 'a1', 'Lost', now()),
    ('b6', 'a2', 'Orphan', null),
    ('b4', null, 'Tied', null),
    ('b3', null, 'Tied', null)`);
  await client.unsafe("insert into notes values ('n1', null), ('n2', null), ('n3', null)");
  await client.unsafe('create materialized view book_titles as select id, title, author_id from books');

  repository = new RowRepository(drizzle(client), rows);
  tied = new TiedRowRepository(drizzle(client), tiedRows);
  authors = new AuthorRepository(drizzle(client, { schema }), authorTable, 'authorTable', READS);
  books = new BookRepository(drizzle(client, { schema }), bookTable, 'bookTable', READS);
  notes = new NoteRepository(drizzle(client, { schema }), noteTable, 'noteTable', READS);
  // The service's one client, schema and all, reads its views as well as its tables.
  bookTitles = new BookTitleRepository(drizzle(client, { schema }), bookTitleView, ['id']);
});

afterAll(async () => {
  await client?.end();
  await container?.stop();
});

describe('the page window a read takes', () => {
  // Counted by executing the read: a window the base imposed on its own would answer a short page and no error.
  it('reads every match where no limit is given', async () => {
    await expect(repository.findAll().then((page) => page.length)).resolves.toBe(150);
  });

  it('serves the window it was given', async () => {
    const page = await repository.findAll({ limit: 3, offset: 2, orderBy: [{ field: 'n', direction: 'desc' }] });
    expect(page.map((row) => row.n)).toEqual([147, 146, 145]);
  });
});

/** Every row a read answers, fetched one row per statement, the way a client walks pages. */
async function walk<R>(read: (offset: number) => Promise<R[]>, count: number): Promise<R[]> {
  const walked: R[] = [];
  for (let offset = 0; offset < count; offset++) walked.push(...(await read(offset)));
  return walked;
}

describe('rows that tie on the order hold one order across every page', () => {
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
          read: { relations: { author: {} } },
          limit: 1,
          offset,
          orderBy: [{ field: 'title', direction: 'asc' }],
        }),
      2,
    );
    expect(walked.map((book) => book.id)).toEqual(['b3', 'b4']);
  });
});

describe('a read names what it loads', () => {
  const b1 = [{ field: 'id', operator: 'equals', value: 'b1' }] as const;

  it('loads the named root columns and the primary key', async () => {
    await expect(books.findAll({ filter: b1, read: { columns: ['title'] } })).resolves.toEqual([
      { id: 'b1', title: 'A Wizard of Earthsea' },
    ]);
  });

  it('loads the primary key alone for no named column', async () => {
    await expect(books.findOneById('b1', { read: { columns: [] } })).resolves.toEqual({ id: 'b1' });
  });

  it('loads exactly the named columns of a relation, and every column where it names none', async () => {
    const narrow = await books.findOneById<Book & { author: unknown }>('b1', {
      read: { columns: [], relations: { author: { columns: ['name'] } } },
    });
    expect(narrow?.author).toEqual({ name: 'Le Guin' });
    const whole = await books.findOneById<Book & { author: unknown }>('b1', {
      read: { columns: [], relations: { author: {} } },
    });
    expect(whole?.author).toEqual({ id: 'a1', name: 'Le Guin', deletedAt: null });
  });

  it('walks a relation reached through another', async () => {
    const book = await books.findOneById<{ id: string; author: { books: { id: string }[] } }>('b1', {
      read: { columns: [], relations: { author: { columns: ['id'], relations: { books: { columns: ['id'] } } } } },
    });
    // The order READS declares for books, title descending.
    expect(book?.author.books.map((one) => one.id)).toEqual(['b2', 'b1']);
  });

  it('refuses a relation or a column the table does not hold, naming its path', async () => {
    await expect(books.findAll({ read: { relations: { publisher: {} } } })).rejects.toThrow(UnknownReadName);
    await expect(books.findAll({ read: { relations: { author: { columns: ['age'] } } } })).rejects.toThrow(
      'bookTable.author.age',
    );
    await expect(books.findAll({ read: { columns: ['isbn'] } })).rejects.toThrow('bookTable.isbn');
  });

  it('narrows a repository given no queryKey, which reads its own table', async () => {
    const page = await repository.findAll<{ id: string }>({
      limit: 2,
      read: { columns: [] },
      orderBy: [{ field: 'n', direction: 'desc' }],
    });
    expect(page).toEqual([{ id: '149' }, { id: '148' }]);
  });
});

describe('the soft-delete condition holds at every level', () => {
  it('leaves marked root rows out unless the read asks for them', async () => {
    await expect(books.findOneById('b5')).resolves.toBeNull();
    await expect(books.findOneById('b5', { softDeleted: true })).resolves.toMatchObject({ id: 'b5' });
  });

  it('leaves the marked rows of a relation that holds many out', async () => {
    const author = await authors.findOneById<{ id: string; books: { id: string }[] }>('a1', {
      read: { columns: [], relations: { books: { columns: ['id'] } } },
    });
    expect(author?.books.map((book) => book.id)).toEqual(['b2', 'b1']);
  });

  it('answers a marked row of a relation to one as no row', async () => {
    const book = await books.findOneById<{ id: string; author: unknown }>('b6', {
      read: { relations: { author: {} } },
    });
    expect(book?.author).toBeNull();
  });

  it("loads a relation's marked rows where that relation asks for them", async () => {
    const author = await authors.findOneById<{ id: string; books: { id: string }[] }>('a1', {
      read: { columns: [], relations: { books: { columns: ['id'], softDeleted: true } } },
    });
    expect(author?.books.map((book) => book.id)).toEqual(['b2', 'b5', 'b1']);
    const book = await books.findOneById<{ id: string; author: { id: string } | null }>('b6', {
      read: { columns: [], relations: { author: { columns: ['id'], softDeleted: true } } },
    });
    expect(book?.author).toEqual({ id: 'a2' });
  });

  it('orders a relation by its own order where it gives one', async () => {
    const author = await authors.findOneById<{ id: string; books: { id: string }[] }>('a1', {
      read: { columns: [], relations: { books: { columns: ['id'], orderBy: [{ field: 'title', direction: 'asc' }] } } },
    });
    expect(author?.books.map((book) => book.id)).toEqual(['b1', 'b2']);
  });
});

describe('a filter and an order reach SQL through the base finder alone', () => {
  it('filters a relationship by the id of the row it points at', async () => {
    const page = await books.findAll({
      filter: [{ field: 'author', operator: 'in', value: ['a1'] }],
      read: { columns: [] },
    });
    expect(page.map((book) => book.id)).toEqual(['b1', 'b2']);
  });

  it('filters and orders by a virtual name, decided at the instant it was handed', async () => {
    const short = await books.findAll({
      filter: [{ field: 'titleLength', operator: 'equals', value: 4 }],
      orderBy: [{ field: 'titleLength', direction: 'asc' }],
      read: { columns: [] },
    });
    expect(short.map((book) => book.id)).toEqual(['b3', 'b4']);
    const at = new Date('2026-01-01T00:00:00.000Z');
    const stamp = [{ field: 'stamp', operator: 'equals', value: at.toISOString() }] as const;
    await expect(books.count({ filter: stamp, at })).resolves.toBe(5);
    await expect(books.count({ filter: stamp, at: new Date('2027-01-01T00:00:00.000Z') })).resolves.toBe(0);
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
      { authorId: 'a1', count: 2 },
      { authorId: 'a2', count: 1 },
      { authorId: null, count: 2 },
    ]);
    const favourite = [{ field: 'favourite', operator: 'equals', value: true }] as const;
    await expect(
      books.countByAuthorId({ filter: favourite, context: { favourite: 'The Dispossessed' } }),
    ).resolves.toEqual([{ authorId: 'a1', count: 1 }]);
  });

  it('refuses a name no column and no virtual entry answers', async () => {
    await expect(books.findAll({ filter: [{ field: 'isbn', operator: 'equals', value: 'x' }] })).rejects.toThrow(
      UnknownQueryField,
    );
    await expect(books.findAll({ orderBy: [{ field: 'isbn', direction: 'asc' }] })).rejects.toThrow(UnknownQueryField);
  });

  it('counts under the filter the page reads, so the total matches it', async () => {
    const [page, total] = await books.findAllAndCountByAuthorId('a1', {
      filter: [{ field: 'title', operator: 'startsWith', value: 'The' }],
      read: { columns: [] },
    });
    expect([page.map((book) => book.id), total]).toEqual([['b2'], 1]);
    await expect(books.count({ filter: [{ field: 'title', operator: 'equals', value: 'Tied' }] })).resolves.toBe(2);
  });

  it('counts every match whatever page window the page takes', async () => {
    const [page, total] = await books.findAllAndCountByAuthorId('a1', { read: { columns: [] }, limit: 1, offset: 1 });
    expect([page.map((book) => book.id), total]).toEqual([['b2'], 2]);
  });
});

describe('the reads keyed by id', () => {
  it('reads every id it is handed, with no page window', async () => {
    const ids = Array.from({ length: 120 }, (_, n) => String(n).padStart(3, '0'));
    await expect(repository.findAllById(ids).then((page) => page.length)).resolves.toBe(120);
  });

  it('answers an empty set without asking the database', async () => {
    await expect(books.findAllById([])).resolves.toEqual([]);
  });

  it('answers whether a live row holds the id', async () => {
    await expect(books.existsById('b1')).resolves.toBe(true);
    await expect(books.existsById('b5')).resolves.toBe(false);
    await expect(books.existsById('b5', { softDeleted: true })).resolves.toBe(true);
  });

  it('soft-deletes every id it is handed', async () => {
    await notes.softDeleteAllById(['n1', 'n2']);
    await expect(notes.findAll().then((page) => page.map((note) => note.id))).resolves.toEqual(['n3']);
  });
});

describe('a view repository reads with the options a table repository takes', () => {
  it('orders as asked, the key of its unique index appended', async () => {
    const page = await bookTitles.findAll({
      filter: [{ field: 'title', operator: 'equals', value: 'Tied' }],
      orderBy: [{ field: 'title', direction: 'asc' }],
    });
    expect(page.map((title) => title.id)).toEqual(['b3', 'b4']);
  });

  it('loads the named columns and the key', async () => {
    const [title] = await bookTitles.findAll({ read: { columns: ['title'] }, limit: 1 });
    expect(title).toEqual({ id: 'b1', title: 'A Wizard of Earthsea' });
  });

  it('counts under the filter it is handed', async () => {
    await expect(bookTitles.count({ filter: [{ field: 'authorId', operator: 'equals', value: 'a1' }] })).resolves.toBe(
      3,
    );
  });
});
