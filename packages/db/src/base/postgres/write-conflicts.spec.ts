import { sql } from 'drizzle-orm';
import { drizzle as drizzleNodePostgres } from 'drizzle-orm/node-postgres';
import { integer, pgTable, primaryKey, text, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePostgresJs } from 'drizzle-orm/postgres-js';
import { Pool } from 'pg';
import postgres from 'postgres';
import { runOnBackend, waitUntilBlockedBy } from '../../testing/blocking-backend.js';
import { startDisposablePostgres, type DisposablePostgres } from '../../testing/disposable-postgres.js';
import type { Database, Executor, Transaction } from './repository.js';
import { POSTGRES_IMAGE } from '../../testing/postgres-image.js';
import {
  deleteAtVersion,
  isSerializationFailure,
  isStaleRootWrite,
  isUniqueViolation,
  StaleRootWrite,
  updateAtVersion,
  type VersionedTable,
} from './write-conflicts.js';

const articlesTable = pgTable('articles', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  slug: text('slug').unique(),
  slugEn: text('slug_en').unique(),
  version: integer('version').notNull(),
});

const tenantArticlesTable = pgTable('tenant_articles', {
  tenantId: text('tenant_id').notNull(),
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  version: integer('version').notNull(),
});

const labelsTable = pgTable(
  'labels',
  {
    articleId: text('article_id').notNull(),
    locale: text('locale').notNull(),
    caption: text('caption'),
  },
  (t) => [unique('labels_article_locale').on(t.articleId, t.locale)],
);

const handlesTable = pgTable(
  'handles',
  { id: text('id').primaryKey(), handle: text('handle').notNull(), handleAlt: text('handle_alt') },
  (t) => [uniqueIndex('handles_handle_idx').on(t.handle)],
);

const tokensTable = pgTable(
  'tokens',
  { id: text('id').primaryKey(), token: text('token').notNull(), tokenAlt: text('token_alt') },
  (t) => [uniqueIndex().on(t.token)],
);

// Never created: it carries the constraint name of `labels` on another table, so only the table check can tell them apart.
const decoyLabelsTable = pgTable(
  'decoy_labels',
  { articleId: text('article_id').notNull(), locale: text('locale').notNull() },
  (t) => [unique('labels_article_locale').on(t.articleId, t.locale)],
);

const notesTable = pgTable('notes', { id: text('id').primaryKey(), noteKey: text('note_key').notNull() });

const pairsTable = pgTable('pairs', { a: text('a').notNull(), b: text('b').notNull() }, (t) => [
  primaryKey({ columns: [t.a, t.b] }),
]);

const schema = { articlesTable, tenantArticlesTable, labelsTable, handlesTable, tokensTable, notesTable, pairsTable };

let postgresServer: DisposablePostgres<typeof schema>;
let nodePostgresPool: Pool;
let postgresJsClient: ReturnType<typeof postgres>;
let repeatableReadPool: Pool;
let repeatableReadClient: ReturnType<typeof postgres>;

beforeAll(async () => {
  postgresServer = await startDisposablePostgres(schema, POSTGRES_IMAGE);
  nodePostgresPool = new Pool({ connectionString: postgresServer.connectionString });
  postgresJsClient = postgres(postgresServer.connectionString);
  repeatableReadPool = new Pool({
    connectionString: postgresServer.connectionString,
    options: '-c default_transaction_isolation=repeatable\\ read',
  });
  repeatableReadClient = postgres(postgresServer.connectionString, {
    connection: { default_transaction_isolation: 'repeatable read' },
  });
});

afterAll(async () => {
  await repeatableReadPool?.end();
  await repeatableReadClient?.end();
  await nodePostgresPool?.end();
  await postgresJsClient?.end();
  await postgresServer?.stop();
});

beforeEach(async () => {
  await postgresServer.db.execute(
    sql`truncate articles, tenant_articles, labels, handles, tokens, notes, pairs restart identity`,
  );
});

const drivers: { name: string; open: () => Executor; openRepeatableRead: () => Executor }[] = [
  {
    name: 'node-postgres',
    open: () => drizzleNodePostgres(nodePostgresPool),
    openRepeatableRead: () => drizzleNodePostgres(repeatableReadPool),
  },
  {
    name: 'postgres-js',
    open: () => drizzlePostgresJs(postgresJsClient),
    openRepeatableRead: () => drizzlePostgresJs(repeatableReadClient),
  },
];

/** Runs `work` in a transaction on `db` and returns the error it fails with, or `null`. */
async function failureOf(db: Executor, work: (tx: Executor) => Promise<unknown>): Promise<unknown> {
  try {
    await db.transaction(work);
    return null;
  } catch (error) {
    return error;
  }
}

async function rows(table: string): Promise<Record<string, unknown>[]> {
  const result = await postgresServer.db.execute(sql.raw(`select * from ${table} order by 1`));
  return result.rows;
}

describe('a cyclic cause chain', () => {
  it('is read once and answers false instead of looping', () => {
    const first = new Error('first');
    const second = new Error('second', { cause: first });
    first.cause = second;

    expect(isStaleRootWrite(first, articlesTable)).toBe(false);
    expect(isSerializationFailure(first)).toBe(false);
    expect(isUniqueViolation(first, articlesTable, articlesTable.slugEn)).toBe(false);
  });
});

const root = { id: 'a1', version: 1, set: { title: 't' } };

describe('the executor a versioned write takes', () => {
  const schema = { articlesTable };

  it('accepts a database or a transaction of any driver and schema, and nothing else', () => {
    const typed = {
      nodePostgres: (db: ReturnType<typeof drizzleNodePostgres<typeof schema>>): Promise<void> =>
        updateAtVersion(db, articlesTable, root),
      postgresJs: (db: ReturnType<typeof drizzlePostgresJs<typeof schema>>): Promise<void> =>
        updateAtVersion(db, articlesTable, root),
      database: (db: Database<typeof schema>): Promise<void> => deleteAtVersion(db, articlesTable, root),
      transaction: (tx: Transaction<typeof schema>): Promise<void> => deleteAtVersion(tx, articlesTable, root),
      // @ts-expect-error a value that is no database or transaction runs no write
      notADatabase: (): Promise<void> => updateAtVersion({}, articlesTable, root),
    };

    expect(Object.keys(typed)).toHaveLength(5);
  });

  it('types a table that carries an id and a version, and refuses one without', () => {
    const named: VersionedTable = articlesTable;
    // @ts-expect-error a table with no version column cannot be saved at a version
    const refused: VersionedTable = pgTable('plain', { id: text('id').primaryKey() });

    expect([named, refused]).toHaveLength(2);
  });
});

describe('a constraint name longer than 63 bytes', () => {
  const longName = `${'a'.repeat(62)}\u00e9tail`;
  const wideTable = pgTable('wide', { id: text('id').primaryKey(), code: text('code') }, (t) => [
    unique(longName).on(t.code),
  ]);

  it('is matched by the name cut at the last whole character within 63 bytes', () => {
    const raised = Object.assign(new Error('duplicate'), { code: '23505', table: 'wide', constraint: 'a'.repeat(62) });

    expect(isUniqueViolation(raised, wideTable, wideTable.code)).toBe(true);
  });

  it('is not matched by a name cut inside a character', () => {
    const raised = Object.assign(new Error('duplicate'), {
      code: '23505',
      table: 'wide',
      constraint: `${'a'.repeat(62)}\ufffd`,
    });

    expect(isUniqueViolation(raised, wideTable, wideTable.code)).toBe(false);
  });
});

describe.each(drivers)('write conflicts over $name', ({ open, openRepeatableRead }) => {
  let db: Executor;

  beforeEach(() => {
    db = open();
  });

  describe('updateAtVersion', () => {
    beforeEach(async () => {
      await postgresServer.db.insert(articlesTable).values({ id: 'a1', title: 'old', version: 3 });
    });

    it('moves the version on and commits the writes beside it when the version still matches', async () => {
      await db.transaction(async (tx) => {
        await updateAtVersion(tx, articlesTable, { id: 'a1', version: 3, set: { title: 'new' } });
        await tx.insert(notesTable).values({ id: 'n1', noteKey: 'k' });
      });

      expect(await rows('articles')).toMatchObject([{ id: 'a1', title: 'new', version: 3 + 1 }]);
      expect(await rows('notes')).toHaveLength(1);
    });

    it('throws a stale write, rolling back the writes beside it, when the version moved on', async () => {
      const error = await failureOf(db, async (tx) => {
        await tx.insert(notesTable).values({ id: 'n1', noteKey: 'k' });
        await updateAtVersion(tx, articlesTable, { id: 'a1', version: 2, set: { title: 'new' } });
      });

      expect(isStaleRootWrite(error, articlesTable)).toBe(true);
      expect(await rows('articles')).toMatchObject([{ title: 'old', version: 3 }]);
      expect(await rows('notes')).toHaveLength(0);
    });

    it('throws a stale write when the row was deleted meanwhile', async () => {
      await postgresServer.db.execute(sql`delete from articles where id = 'a1'`);

      const error = await failureOf(db, (tx) =>
        updateAtVersion(tx, articlesTable, { id: 'a1', version: 3, set: { title: 'new' } }),
      );

      expect(isStaleRootWrite(error, articlesTable)).toBe(true);
    });

    it('names the table and the id as properties of a fixed message', async () => {
      const error = await failureOf(db, (tx) =>
        updateAtVersion(tx, articlesTable, { id: 'a1', version: 2, set: { title: 'new' } }),
      );

      const cause = error instanceof Error ? error.cause : undefined;
      const stale = error instanceof StaleRootWrite ? error : cause;
      expect(stale).toBeInstanceOf(StaleRootWrite);
      expect(stale).toMatchObject({
        message: 'The root was saved at another version since it was loaded',
        table: 'articles',
        id: 'a1',
      });
    });

    it('is not recognised as stale on another table or for another error', async () => {
      const error = await failureOf(db, (tx) =>
        updateAtVersion(tx, articlesTable, { id: 'a1', version: 2, set: { title: 'new' } }),
      );

      expect(isStaleRootWrite(error, tenantArticlesTable)).toBe(false);
      expect(isStaleRootWrite(new Error('boom'), articlesTable)).toBe(false);
      expect(isStaleRootWrite('boom', articlesTable)).toBe(false);
    });
  });

  describe('deleteAtVersion', () => {
    beforeEach(async () => {
      await postgresServer.db.insert(articlesTable).values({ id: 'a1', title: 'old', version: 3 });
    });

    it('deletes the root and commits the writes beside it when the version still matches', async () => {
      await db.transaction(async (tx) => {
        await deleteAtVersion(tx, articlesTable, { id: 'a1', version: 3 });
        await tx.insert(notesTable).values({ id: 'n1', noteKey: 'k' });
      });

      expect(await rows('articles')).toHaveLength(0);
      expect(await rows('notes')).toHaveLength(1);
    });

    it('throws a stale write and keeps the root when the version moved on', async () => {
      const error = await failureOf(db, (tx) => deleteAtVersion(tx, articlesTable, { id: 'a1', version: 2 }));

      expect(isStaleRootWrite(error, articlesTable)).toBe(true);
      expect(await rows('articles')).toHaveLength(1);
    });
  });

  describe('isUniqueViolation', () => {
    it('names the column that holds the duplicate, not one whose name it prefixes', async () => {
      await postgresServer.db.insert(articlesTable).values({ id: 'a1', title: 't', slugEn: 'x', version: 1 });

      const error = await failureOf(db, (tx) =>
        tx.insert(articlesTable).values({ id: 'a2', title: 't', slugEn: 'x', version: 1 }),
      );

      expect(isUniqueViolation(error, articlesTable, articlesTable.slug)).toBe(false);
      expect(isUniqueViolation(error, articlesTable, articlesTable.slugEn)).toBe(true);
    });

    it('is true for each member of a composite unique constraint, and false for a column outside it', async () => {
      await postgresServer.db.insert(labelsTable).values({ articleId: 'a1', locale: 'en' });

      const error = await failureOf(db, (tx) => tx.insert(labelsTable).values({ articleId: 'a1', locale: 'en' }));

      expect(isUniqueViolation(error, labelsTable, labelsTable.articleId)).toBe(true);
      expect(isUniqueViolation(error, labelsTable, labelsTable.locale)).toBe(true);
      expect(isUniqueViolation(error, labelsTable, labelsTable.caption)).toBe(false);
    });

    it('is true for each member of a composite primary key', async () => {
      await postgresServer.db.insert(pairsTable).values({ a: 'x', b: 'y' });

      const error = await failureOf(db, (tx) => tx.insert(pairsTable).values({ a: 'x', b: 'y' }));

      expect(isUniqueViolation(error, pairsTable, pairsTable.a)).toBe(true);
      expect(isUniqueViolation(error, pairsTable, pairsTable.b)).toBe(true);
    });

    it('is true for the column of a single primary key', async () => {
      await postgresServer.db.insert(notesTable).values({ id: 'n1', noteKey: 'k' });

      const error = await failureOf(db, (tx) => tx.insert(notesTable).values({ id: 'n1', noteKey: 'j' }));

      expect(isUniqueViolation(error, notesTable, notesTable.id)).toBe(true);
      expect(isUniqueViolation(error, notesTable, notesTable.noteKey)).toBe(false);
    });

    it('is true for the column of a unique index, not for one its name prefixes', async () => {
      await postgresServer.db.insert(handlesTable).values({ id: 'h1', handle: 'x' });

      const error = await failureOf(db, (tx) => tx.insert(handlesTable).values({ id: 'h2', handle: 'x' }));

      expect(isUniqueViolation(error, handlesTable, handlesTable.handle)).toBe(true);
      expect(isUniqueViolation(error, handlesTable, handlesTable.handleAlt)).toBe(false);
    });

    it('is true for the column of an unnamed unique index, named the way the migration names it', async () => {
      await postgresServer.db.insert(tokensTable).values({ id: 't1', token: 'x' });

      const error = await failureOf(db, (tx) => tx.insert(tokensTable).values({ id: 't2', token: 'x' }));

      expect(isUniqueViolation(error, tokensTable, tokensTable.token)).toBe(true);
      expect(isUniqueViolation(error, tokensTable, tokensTable.tokenAlt)).toBe(false);
    });

    it('is false for another table that declares the same constraint name', async () => {
      await postgresServer.db.insert(labelsTable).values({ articleId: 'a1', locale: 'en' });
      const error = await failureOf(db, (tx) => tx.insert(labelsTable).values({ articleId: 'a1', locale: 'en' }));

      expect(isUniqueViolation(error, decoyLabelsTable, decoyLabelsTable.articleId)).toBe(false);
    });

    it('is false for another table and for an error that is not a unique violation', async () => {
      await postgresServer.db.insert(articlesTable).values({ id: 'a1', title: 't', slugEn: 'x', version: 1 });
      const error = await failureOf(db, (tx) =>
        tx.insert(articlesTable).values({ id: 'a2', title: 't', slugEn: 'x', version: 1 }),
      );

      expect(isUniqueViolation(error, notesTable, notesTable.noteKey)).toBe(false);
      expect(isUniqueViolation(new Error('boom'), articlesTable, articlesTable.slugEn)).toBe(false);
      expect(isUniqueViolation('boom', articlesTable, articlesTable.slugEn)).toBe(false);
    });
  });

  describe('isSerializationFailure', () => {
    it('is true for the second of two REPEATABLE READ writers of one row, and false for other errors', async () => {
      await postgresServer.db.insert(articlesTable).values({ id: 'a1', title: 'old', version: 1 });
      const repeatableRead = openRepeatableRead();
      let release = (): void => undefined;
      const released = new Promise<void>((resolve) => (release = resolve));
      let markUpdated = (): void => undefined;
      const updated = new Promise<void>((resolve) => (markUpdated = resolve));

      const first = runOnBackend(repeatableRead, async (tx) => {
        await updateAtVersion(tx, articlesTable, { id: 'a1', version: 1, set: { title: 'first' } });
        markUpdated();
        await released;
      });
      await updated;
      const second = runOnBackend(repeatableRead, (tx) =>
        updateAtVersion(tx, articlesTable, { id: 'a1', version: 1, set: { title: 'second' } }),
      );
      await waitUntilBlockedBy(postgresServer.db, second, first);
      release();
      await first.result;

      const error = await second.result.then(
        () => null,
        (failure: unknown) => failure,
      );

      expect(isSerializationFailure(error)).toBe(true);
      expect(isStaleRootWrite(error, articlesTable)).toBe(false);
      expect(isSerializationFailure(new Error('boom'))).toBe(false);
      expect(await rows('articles')).toMatchObject([{ title: 'first', version: 2 }]);
    });
  });
});
