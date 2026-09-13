import { guardResourceQuery, type ResourceQuery } from '@zeroxsolutions/query';
import { relations } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/postgres-js';
import { BaseRepository } from '../base/postgres/repository.js';
import type { TableQuery } from './table-query.js';

const authorTable = pgTable('authors', { id: text('id').primaryKey(), name: text('name') });
const bookTable = pgTable('books', { id: text('id').primaryKey(), authorId: text('author_id'), title: text('title') });
const authorRelations = relations(authorTable, ({ many }) => ({ books: many(bookTable) }));
const bookRelations = relations(bookTable, ({ one }) => ({
  author: one(authorTable, { fields: [bookTable.authorId], references: [authorTable.id] }),
}));
const schema = { authorTable, bookTable, authorRelations, bookRelations };

class BookRepository extends BaseRepository<typeof bookTable, typeof schema, 'bookTable'> {}

const bookQueryPermits = {
  fields: { books: ['title', 'author'], authors: ['name', 'books'] },
  include: ['author', 'author.books'],
} as const satisfies TableQuery<typeof schema, 'bookTable'>;

describe('TableQuery', () => {
  it('passes a query guarded under schema-checked permits to a finder without a cast', () => {
    const books = new BookRepository(drizzle.mock({ schema }), bookTable, 'bookTable');
    const parsed: ResourceQuery = { fields: { books: ['title'] }, include: ['author'] };
    const read = (): Promise<unknown> => books.findOne(undefined, guardResourceQuery(parsed, bookQueryPermits));
    expect(read).toBeTypeOf('function');
  });

  it('refuses what the schema does not hold', () => {
    const refused = [
      // @ts-expect-error - `publisher` is neither a column nor a relation of books
      { fields: { books: ['publisher'] } },
      // @ts-expect-error - a fieldset is keyed by table name, never by the export name
      { fields: { bookTable: ['title'] } },
      // @ts-expect-error - the foreign key's database name is not its property name
      { fields: { books: ['author_id'] } },
      // @ts-expect-error - books reach no `publisher` relation
      { include: ['publisher'] },
      // @ts-expect-error - authors reach no `publisher` relation either
      { include: ['author.publisher'] },
    ] satisfies TableQuery<typeof schema, 'bookTable'>[];
    expect(refused).toHaveLength(5);
  });
});
