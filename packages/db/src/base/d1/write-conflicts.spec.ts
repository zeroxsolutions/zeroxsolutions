import { generateSQLiteDrizzleJson, generateSQLiteMigration } from 'drizzle-kit/api';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { integer, primaryKey, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';
import { DatabaseSync } from 'node:sqlite';
import { FakeD1Database } from './d1.testing.js';
import {
  isStaleRootWrite,
  isUniqueViolation,
  versionedRootDelete,
  versionedRootUpdate,
  type VersionedTable,
} from './write-conflicts.js';

const articlesTable = sqliteTable('articles', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  slug: text('slug').unique(),
  slugEn: text('slug_en').unique(),
  version: integer('version').notNull(),
});

const tenantArticlesTable = sqliteTable('tenant_articles', {
  tenantId: text('tenant_id').notNull(),
  id: text('id').primaryKey().notNull(),
  title: text('title').notNull(),
  version: integer('version').notNull(),
});

const labelsTable = sqliteTable(
  'labels',
  {
    articleId: text('article_id').notNull(),
    locale: text('locale').notNull(),
    caption: text('caption'),
  },
  (t) => [unique('labels_article_locale').on(t.articleId, t.locale)],
);

const recordsTable = sqliteTable('records', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  version: integer('version').notNull(),
});

const defaultedIdTable = sqliteTable('defaulted_ids', {
  id: text('id')
    .primaryKey()
    .default(sql`'unset'`),
  title: text('title').notNull(),
  version: integer('version').notNull(),
});

const notesTable = sqliteTable('notes', {
  id: text('id').primaryKey(),
  noteKey: text('note_key').notNull(),
});

// A table keyed by a composite primary key, a second composite shape to prove each member is recognised.
const pairsTable = sqliteTable('pairs', { a: text('a').notNull(), b: text('b').notNull() }, (t) => [
  primaryKey({ columns: [t.a, t.b] }),
]);

let underlying: DatabaseSync;
let db: ReturnType<typeof drizzle>;

beforeEach(async () => {
  underlying = new DatabaseSync(':memory:');
  for (const statement of await generateSQLiteMigration(
    await generateSQLiteDrizzleJson({}),
    await generateSQLiteDrizzleJson({
      articlesTable,
      tenantArticlesTable,
      labelsTable,
      notesTable,
      pairsTable,
      recordsTable,
      defaultedIdTable,
    }),
  )) {
    underlying.exec(statement);
  }
  db = drizzle(new FakeD1Database(underlying));
});

afterEach(() => {
  underlying.close();
});

/** Runs `statements` as one batch and returns the error it fails with, or `null`. */
async function failureOf(statements: Parameters<typeof db.batch>[0]): Promise<unknown> {
  try {
    await db.batch(statements);
    return null;
  } catch (error) {
    return error;
  }
}

describe('versionedRootUpdate', () => {
  beforeEach(() => {
    underlying.exec("INSERT INTO articles (id, title, version) VALUES ('a1', 'old', 3)");
  });

  it('moves the version on and commits the statements batched after it when the version still matches', async () => {
    await db.batch([
      ...versionedRootUpdate(db, articlesTable, { id: 'a1', version: 3, set: { title: 'new' } }),
      db.insert(notesTable).values({ id: 'n1', noteKey: 'k' }),
    ]);

    expect(underlying.prepare("SELECT title, version FROM articles WHERE id = 'a1'").get()).toEqual({
      title: 'new',
      version: 4,
    });
    expect(underlying.prepare('SELECT count(*) AS n FROM notes').get()).toEqual({ n: 1 });
  });

  it('fails the batch as a stale write, rolling back the statements after it, when the version moved on', async () => {
    const error = await failureOf([
      ...versionedRootUpdate(db, articlesTable, { id: 'a1', version: 2, set: { title: 'new' } }),
      db.insert(notesTable).values({ id: 'n1', noteKey: 'k' }),
    ]);

    expect(isStaleRootWrite(error, articlesTable)).toBe(true);
    expect(underlying.prepare("SELECT title, version FROM articles WHERE id = 'a1'").get()).toEqual({
      title: 'old',
      version: 3,
    });
    expect(underlying.prepare('SELECT count(*) AS n FROM notes').get()).toEqual({ n: 0 });
  });

  it('fails the batch as a stale write when the row was deleted meanwhile', async () => {
    underlying.exec("DELETE FROM articles WHERE id = 'a1'");

    const error = await failureOf(
      versionedRootUpdate(db, articlesTable, { id: 'a1', version: 3, set: { title: 'new' } }),
    );

    expect(isStaleRootWrite(error, articlesTable)).toBe(true);
  });

  it('is recognised when a NOT NULL column without a default is declared before the id', async () => {
    underlying.exec("INSERT INTO tenant_articles (tenant_id, id, title, version) VALUES ('t', 'a1', 'old', 1)");

    const error = await failureOf(
      versionedRootUpdate(db, tenantArticlesTable, { id: 'a1', version: 9, set: { title: 'new' } }),
    );

    expect(isStaleRootWrite(error, tenantArticlesTable)).toBe(true);
  });

  it('is not recognised as stale on another table or for another error', async () => {
    const error = await failureOf(
      versionedRootUpdate(db, articlesTable, { id: 'a1', version: 2, set: { title: 'new' } }),
    );

    expect(isStaleRootWrite(error, tenantArticlesTable)).toBe(false);
    expect(isStaleRootWrite(new Error('boom'), articlesTable)).toBe(false);
    expect(isStaleRootWrite('boom', articlesTable)).toBe(false);
  });
});

describe('isStaleRootWrite on a later NOT NULL column', () => {
  it('is false for a genuine NULL in a column whose name the id prefixes', async () => {
    const error = await failureOf([db.run(sql`insert into records (id, identifier, version) values ('r1', null, 1)`)]);

    expect(isStaleRootWrite(error, recordsTable)).toBe(false);
  });
});

describe('isStaleRootWrite on an id with a SQL default', () => {
  it('is recognised, because the guard names the id explicitly and the default does not apply', async () => {
    underlying.exec("INSERT INTO defaulted_ids (id, title, version) VALUES ('d1', 'old', 1)");

    const error = await failureOf(
      versionedRootUpdate(db, defaultedIdTable, { id: 'd1', version: 9, set: { title: 'new' } }),
    );

    expect(isStaleRootWrite(error, defaultedIdTable)).toBe(true);
  });
});

describe('versionedRootDelete', () => {
  beforeEach(() => {
    underlying.exec("INSERT INTO articles (id, title, version) VALUES ('a1', 'old', 3)");
  });

  it('deletes the root and commits the statements around it when the version still matches', async () => {
    await db.batch([
      ...versionedRootDelete(db, articlesTable, { id: 'a1', version: 3 }),
      db.insert(notesTable).values({ id: 'n1', noteKey: 'k' }),
    ]);

    expect(underlying.prepare('SELECT count(*) AS n FROM articles').get()).toEqual({ n: 0 });
    expect(underlying.prepare('SELECT count(*) AS n FROM notes').get()).toEqual({ n: 1 });
  });

  it('fails the batch as a stale write and keeps the root when the version moved on', async () => {
    const error = await failureOf(versionedRootDelete(db, articlesTable, { id: 'a1', version: 2 }));

    expect(isStaleRootWrite(error, articlesTable)).toBe(true);
    expect(underlying.prepare('SELECT count(*) AS n FROM articles').get()).toEqual({ n: 1 });
  });
});

describe('isUniqueViolation', () => {
  it('names the column that holds the duplicate, not one whose name it prefixes', async () => {
    underlying.exec("INSERT INTO articles (id, title, slug_en, version) VALUES ('a1', 't', 'x', 1)");

    const error = await failureOf([db.insert(articlesTable).values({ id: 'a2', title: 't', slugEn: 'x', version: 1 })]);

    expect(isUniqueViolation(error, articlesTable, articlesTable.slug)).toBe(false);
    expect(isUniqueViolation(error, articlesTable, articlesTable.slugEn)).toBe(true);
  });

  it('is true for each member of a composite unique index, and false for a column outside it', async () => {
    underlying.exec("INSERT INTO labels (article_id, locale) VALUES ('a1', 'en')");

    const error = await failureOf([db.insert(labelsTable).values({ articleId: 'a1', locale: 'en' })]);

    expect(isUniqueViolation(error, labelsTable, labelsTable.articleId)).toBe(true);
    expect(isUniqueViolation(error, labelsTable, labelsTable.locale)).toBe(true);
    expect(isUniqueViolation(error, labelsTable, labelsTable.caption)).toBe(false);
  });

  it('is true for each member of a composite primary key', async () => {
    underlying.exec("INSERT INTO pairs (a, b) VALUES ('x', 'y')");

    const error = await failureOf([db.insert(pairsTable).values({ a: 'x', b: 'y' })]);

    expect(isUniqueViolation(error, pairsTable, pairsTable.a)).toBe(true);
    expect(isUniqueViolation(error, pairsTable, pairsTable.b)).toBe(true);
  });

  it('is false for another table and for an error that is not a unique violation', async () => {
    underlying.exec("INSERT INTO articles (id, title, slug_en, version) VALUES ('a1', 't', 'x', 1)");
    const error = await failureOf([db.insert(articlesTable).values({ id: 'a2', title: 't', slugEn: 'x', version: 1 })]);

    expect(isUniqueViolation(error, notesTable, notesTable.noteKey)).toBe(false);
    expect(isUniqueViolation(new Error('boom'), articlesTable, articlesTable.slugEn)).toBe(false);
  });
});

describe('a cyclic cause chain', () => {
  it('is read once and answers false instead of looping', () => {
    const first = new Error('first');
    const second = new Error('second', { cause: first });
    first.cause = second;

    expect(isStaleRootWrite(first, articlesTable)).toBe(false);
    expect(isUniqueViolation(first, articlesTable, articlesTable.slugEn)).toBe(false);
  });
});

describe('VersionedTable', () => {
  it('refuses a table whose id is an integer rowid', () => {
    const rowidTable = sqliteTable('rowids', { id: integer('id').primaryKey(), version: integer('version').notNull() });

    // @ts-expect-error an INTEGER PRIMARY KEY id turns the guard's NULL into a fresh rowid
    const refused: VersionedTable = rowidTable;
    const accepted: VersionedTable = articlesTable;

    expect([refused, accepted]).toHaveLength(2);
  });
});
