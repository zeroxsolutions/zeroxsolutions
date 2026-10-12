import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { eq, relations } from 'drizzle-orm';
import { integer, pgMaterializedView, pgTable, text } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { POSTGRES_IMAGE } from '../../testing/postgres-image.js';
import { MAX_PAGE_SIZE } from '../../utils/constants.js';
import { BaseRepository, BaseViewRepository } from './repository.js';

const rows = pgTable('rows', { id: text('id').primaryKey(), n: integer('n') });

// Three rows that tie on `rank`, inserted in reverse key order, so the table's own order and the key
// order differ and a read that orders by `rank` alone answers the first.
const tiedRows = pgTable('tied_rows', { id: text('id').primaryKey(), rank: integer('rank') });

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
const bookTitleView = pgMaterializedView('book_titles').as((qb) =>
  qb.select({ id: bookTable.id, title: bookTable.title, authorId: bookTable.authorId }).from(bookTable),
);

class RowRepository extends BaseRepository<typeof rows> {}
class TiedRowRepository extends BaseRepository<typeof tiedRows> {}
class BookRepository extends BaseRepository<typeof bookTable, typeof schema, 'bookTable'> {}
class BookTitleRepository extends BaseViewRepository<typeof bookTitleView, typeof schema> {}

/** A book row plus whatever the include fetched alongside it. */
type BookWith<T> = typeof bookTable.$inferSelect & T;

let repository: RowRepository;
let tied: TiedRowRepository;
let books: BookRepository;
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
  await client.unsafe('create table authors (id text primary key, name text)');
  await client.unsafe('create table books (id text primary key, author_id text, title text)');
  await client.unsafe("insert into authors values ('a1', 'Le Guin')");
  await client.unsafe("insert into books values ('b1', 'a1', 'A Wizard of Earthsea')");
  await client.unsafe("insert into books values ('b2', 'a1', 'The Dispossessed')");
  await client.unsafe('create table tied_rows (id text primary key, rank integer)');
  await client.unsafe("insert into tied_rows values ('c', 1), ('b', 1), ('a', 1)");
  // Two books that tie on title, inserted in reverse key order, for the relational branch.
  await client.unsafe("insert into books values ('b4', null, 'Tied'), ('b3', null, 'Tied')");
  await client.unsafe('create materialized view book_titles as select id, title, author_id from books');

  repository = new RowRepository(drizzle(client), rows);
  books = new BookRepository(drizzle(client, { schema }), bookTable, 'bookTable');
  // The service's one client, schema and all, reads its views as well as its tables.
  bookTitles = new BookTitleRepository(drizzle(client, { schema }), bookTitleView);
  tied = new TiedRowRepository(drizzle(client), tiedRows);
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

/** Every row a read answers, fetched one row per statement, the way a client walks pages. */
async function walk<R>(read: (offset: number) => Promise<R[]>, rows: number): Promise<R[]> {
  const walked: R[] = [];
  for (let offset = 0; offset < rows; offset++) walked.push(...(await read(offset)));
  return walked;
}

describe('rows that tie on the sort hold one order across every page', () => {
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
    // @ts-expect-error - a caller holding an unguarded string still reaches the runtime refusal
    await expect(books.findAll(undefined, { include: ['publisher'] })).rejects.toThrow('publisher');
  });

  it('names the whole path when the unresolvable segment is a nested one', async () => {
    // @ts-expect-error - as above, one relation further in
    await expect(books.findAll(undefined, { include: ['author.publisher'] })).rejects.toThrow(
      'author.publisher',
    );
  });
});

describe('a fieldset narrows what the finder loads', () => {
  it('loads the named columns and the primary key', async () => {
    const [book] = await books.findAll<{ id: string; title: string | null }>(undefined, {
      fields: { books: ['title'] },
    });
    expect(book).toEqual({ id: 'b1', title: 'A Wizard of Earthsea' });
  });

  it('loads the primary key alone for an empty fieldset', async () => {
    const book = await books.findOne<{ id: string }>(undefined, { fields: { books: [] } });
    expect(book).toEqual({ id: 'b1' });
  });

  it('loads the related primary key for a relationship the fieldset names', async () => {
    const book = await books.findOne<{ id: string; author: { id: string } | null }>(undefined, {
      fields: { books: ['author'] },
    });
    expect(book).toEqual({ id: 'b1', author: { id: 'a1' } });
  });

  it('loads an included relation under its own table fieldset', async () => {
    const book = await books.findOne<{ id: string; title: string | null; author: { id: string; name: string | null } }>(
      undefined,
      { fields: { books: ['title'], authors: ['name'] }, include: ['author'] },
    );
    expect(book).toEqual({ id: 'b1', title: 'A Wizard of Earthsea', author: { id: 'a1', name: 'Le Guin' } });
  });

  it('keeps linkage for a relationship reached again below an include', async () => {
    const book = await books.findOne<{ id: string; author: { id: string; books: { id: string }[] } }>(undefined, {
      fields: { books: [], authors: ['books'] },
      include: ['author'],
    });
    expect(book).toEqual({ id: 'b1', author: { id: 'a1', books: [{ id: 'b1' }, { id: 'b2' }] } });
  });

  it('gives a relation spelled out in `with` its own shape over the one `include` builds', async () => {
    const book = await books.findOne<{ id: string; author: { id: string; name: string | null } }>(undefined, {
      fields: { books: [], authors: [] },
      include: ['author'],
      with: { author: true },
    });
    expect(book?.author).toEqual({ id: 'a1', name: 'Le Guin' });
  });

  it('adds root `columns` to the fieldset, for what the caller computes from', async () => {
    const book = await books.findOne(undefined, { fields: { books: ['title'] }, columns: { authorId: true } });
    expect(book).toEqual({ id: 'b1', title: 'A Wizard of Earthsea', authorId: 'a1' });
  });

  it('narrows nothing through root `columns` where no fieldset was given', async () => {
    const book = await books.findOne(undefined, { columns: { title: true } });
    expect(book).toEqual({ id: 'b1', authorId: 'a1', title: 'A Wizard of Earthsea' });
  });

  it('narrows a repository given no queryKey, which reads its own table', async () => {
    const page = await repository.findAll<{ id: string }>(undefined, {
      limit: 2,
      fields: { rows: [] },
      sort: [{ field: 'n', direction: 'desc' }],
    });
    expect(page).toEqual([{ id: '149' }, { id: '148' }]);
  });
});

describe('a fieldset narrows what the view repository loads', () => {
  it('loads the named columns and the key selected from the table', async () => {
    const [title] = await bookTitles.findAll(undefined, { fields: { book_titles: ['title'] } });
    expect(title).toEqual({ id: 'b1', title: 'A Wizard of Earthsea' });
  });

  it('loads the key alone for an empty fieldset', async () => {
    await expect(bookTitles.findOne(undefined, { fields: { book_titles: [] } })).resolves.toEqual({ id: 'b1' });
  });

  it('loads every column where no fieldset was given', async () => {
    await expect(bookTitles.findOne(undefined)).resolves.toEqual({
      id: 'b1',
      title: 'A Wizard of Earthsea',
      authorId: 'a1',
    });
  });
});
